import { extractReport, classifyEscalation } from "../gnani/llm.ts";
import { extractAreaFromText, extractDurationFromText, normalizeArea, normalizeDuration } from "./normalize.ts";
import { normalizeLanguageCode } from "./readback.ts";
import cropStages from "../../data/crop_stages.json" with { type: "json" };

export type Report = any;
export const sessions = new Map<string, Report>();

export function newReport(sessionId: string): Report {
  const now = new Date();
  const report = {
    report_id: `FV-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${sessionId.replaceAll("-", "").toUpperCase()}`,
    created_at: now.toISOString(),
    language: "hi",
    farmer: { name: null, village: null, district: null },
    crop: null,
    sowing_date: null,
    sowing_date_text: null,
    growth_stage: null,
    symptom: null,
    symptom_category: null,
    area_affected: null,
    since_when: null,
    escalate: false,
    escalation_reasons: [],
    escalation_layers: [],
    field_confidence: {},
    field_confirmations: {},
    sowing_age_days: null,
    growth_stage_inferred: false,
    transcript: "",
    audio_clip_ref: null
  };
  sessions.set(sessionId, report);
  return report;
}

export function mergeMentioned(report: Report, extracted: any, correctionField?: string) {
  const fieldMap: Record<string, string[]> = {
    crop: ["crop"],
    sowing_date: ["sowing_date", "sowing_date_text"],
    growth_stage: ["growth_stage"],
    symptom: ["symptom", "symptom_category"],
    area_affected: ["area_affected"],
    since_when: ["since_when"]
  };
  const keys = correctionField ? (fieldMap[correctionField] || []) : ["crop", "sowing_date", "sowing_date_text", "growth_stage", "symptom", "symptom_category", "language"];
  for (const key of keys) {
    if (key === "area_affected" || key === "since_when") continue;
    if (extracted?.[key] !== undefined && extracted[key] !== null) report[key] = extracted[key];
  }
  if (!correctionField && extracted?.farmer && typeof extracted.farmer === "object") {
    report.farmer = { ...report.farmer, ...Object.fromEntries(Object.entries(extracted.farmer).filter(([, v]) => v !== null)) };
  }
  if ((!correctionField || correctionField === "area_affected") && extracted?.area_affected?.raw) {
    const area = normalizeArea(extracted.area_affected.raw);
    if (area) {
      report.area_affected = area;
      report.field_confirmations.area_affected = false;
    }
  }
  if ((!correctionField || correctionField === "since_when") && extracted?.since_when?.raw) {
    const duration = normalizeDuration(extracted.since_when.raw);
    if (duration) {
      report.since_when = duration;
      report.field_confirmations.since_when = false;
    }
  }
  if (!correctionField && extracted?.field_confidence) report.field_confidence = { ...report.field_confidence, ...extracted.field_confidence };
}

function shouldUpdate(field: string, correctionField?: string) {
  return !correctionField || correctionField === field;
}

function inferGrowthStage(report: Report) {
  const stages = (cropStages as Record<string, Array<{ days: number; stage: string }>>)[String(report.crop || "").toLowerCase()];
  if (report.growth_stage || report.sowing_age_days == null || !stages?.length) return;
  const stage = [...stages].sort((a, b) => a.days - b.days).filter((item) => item.days <= report.sowing_age_days).pop();
  if (stage) {
    report.growth_stage = stage.stage;
    report.growth_stage_inferred = true;
  }
}

export function deterministicExtraction(transcript: string, report: Report, correctionField?: string) {
  const t = transcript.toLowerCase();
  if (shouldUpdate("crop", correctionField)) {
    if (/\bwheat\b|\bgehun\b|गेहूं|गेहूँ|గోధుమ|கோதுமை|ಗೋಧಿ|ഗോതമ്പ്|গম|ઘઉં|गहू|ਕਣਕ/.test(t)) report.crop = "wheat";
    if (/\brice\b|\bdhan\b|धान|ধান|ચોખા|ಅಕ್ಕಿ|അരി|तांदूळ|ਚੌਲ|அரிசி|వరి|బియ్యం/.test(t)) report.crop = "rice";
    if (/\bcotton\b|\bkapas\b|कपास|তুলা|કપાસ|ಹತ್ತಿ|പരുത്തി|कापूस|ਕਪਾਹ|பருத்தி|పత్తి/.test(t)) report.crop = "cotton";
  }

  if (shouldUpdate("area_affected", correctionField)) {
    const area = extractAreaFromText(transcript);
    if (area) {
      report.area_affected = area;
      report.field_confirmations.area_affected = false;
    }
  }

  if (shouldUpdate("since_when", correctionField)) {
    const duration = extractDurationFromText(transcript);
    if (duration) {
      report.since_when = duration;
      report.field_confirmations.since_when = false;
    }
  }

  if (shouldUpdate("sowing_date", correctionField) && /(sow|boya|बोया|बोई|बुवाई|वाया|বপন|વાવ|ಬಿತ್ತ|വിതച്ച|पेरणी|ਬੀਜ|விதை|విత్త)/i.test(t)
      && /(ago|pehle|पहले|पूर्व|முன்|ముందు|ಹಿಂದೆ|আগে|પહેલાં)/i.test(t)) {
    const age = extractDurationFromText(transcript);
    if (age) {
      report.sowing_age_days = age.days;
      report.sowing_date_text = `${age.days} days ago`;
    }
  }

  if (shouldUpdate("symptom", correctionField) && /yellow|peel|peela|peeli|pili|पीला|पीले|হলুদ|પીળા|ಹಳದಿ|മഞ്ഞ|पिवळी|ਪੀਲੇ|மஞ்சள்|పసుపు/i.test(t)) {
    report.symptom = "leaves yellowing";
    report.symptom_category = "widespread_yellowing";
  }
  if (shouldUpdate("symptom", correctionField) && /wilt|murjha|murjhha|murjhe|मुरझा|ঝিমিয়ে|કરમાઈ|ಬಾಡಿ|വാടി|कोमेज|ਮੁਰਝਾ|வாடி|వాడి/i.test(t)) {
    report.symptom = "sudden wilting";
    report.symptom_category = "sudden_wilting";
  }
  if (shouldUpdate("symptom", correctionField) && /swarm|insect|pest|locust|कीट|टिड्डी|कीड़े|कीड़ों|कीड़ा|keede|keeda|keeton|পোকা|পতঙ্গ|જીવાત|તીડ|ಕೀಟ|ಮಿಡತೆ|കീടം|വെട്ടുക്കിളി|कीड|टोळ|ਕੀੜੇ|ਟਿੱਡੀ|பூச்சி|வெட்டுக்கிளி|పురుగు|మిడత/i.test(t)) {
    report.symptom = "large insect swarm";
    report.symptom_category = "pest_swarm";
  }
  inferGrowthStage(report);
}

export function requiredFollowup(report: Report, languageCode = "hi-IN") {
  const code = normalizeLanguageCode(languageCode);
  const questions: Record<string, string[]> = {
    "hi-IN": ["कृपया फसल का नाम बताइए।", "फसल कब बोई गई थी?", "फसल किस वृद्धि अवस्था में है?", "फसल में क्या लक्षण दिख रहे हैं?", "कितने क्षेत्र में समस्या है?", "यह समस्या कब से है?"],
    "bn-IN": ["কৃষক, ফসলের নাম বলুন।", "ফসল কখন বপন করা হয়েছিল?", "ফসলটি কোন বৃদ্ধির পর্যায়ে আছে?", "ফসলের কোন লক্ষণ দেখা যাচ্ছে?", "কত এলাকায় সমস্যা আছে?", "সমস্যাটি কতদিন ধরে আছে?"],
    "en-IN": ["Please tell me the crop name.", "When was the crop sown?", "What growth stage is the crop in?", "What symptoms are visible?", "How much area is affected?", "When did the problem start?"],
    "gu-IN": ["કૃપા કરી પાકનું નામ કહો.", "પાક ક્યારે વાવાયો હતો?", "પાક કયા વૃદ્ધિ તબક્કામાં છે?", "પાકમાં કયા લક્ષણો દેખાય છે?", "કેટલા વિસ્તારમાં સમસ્યા છે?", "સમસ્યા ક્યારથી છે?"],
    "kn-IN": ["ದಯವಿಟ್ಟು ಬೆಳೆಯ ಹೆಸರನ್ನು ಹೇಳಿ.", "ಬೆಳೆಯನ್ನು ಯಾವಾಗ ಬಿತ್ತನೆ ಮಾಡಿದರು?", "ಬೆಳೆ ಯಾವ ಬೆಳವಣಿಗೆಯ ಹಂತದಲ್ಲಿದೆ?", "ಬೆಳೆಯಲ್ಲಿ ಯಾವ ಲಕ್ಷಣಗಳು ಕಾಣಿಸುತ್ತವೆ?", "ಎಷ್ಟು ಪ್ರದೇಶದಲ್ಲಿ ಸಮಸ್ಯೆ ಇದೆ?", "ಸಮಸ್ಯೆ ಯಾವಾಗಿನಿಂದ ಇದೆ?"],
    "ml-IN": ["ദയവായി വിളയുടെ പേര് പറയുക.", "വിള എപ്പോഴാണ് വിതച്ചത്?", "വിള ഏതു വളർച്ചാ ഘട്ടത്തിലാണ്?", "വിളയിൽ എന്ത് ലക്ഷണങ്ങൾ കാണുന്നു?", "എത്ര സ്ഥലത്താണ് പ്രശ്നം?", "പ്രശ്നം എപ്പോഴുമുതൽ ഉണ്ട്?"],
    "mr-IN": ["कृपया पिकाचे नाव सांगा.", "पीक कधी पेरले होते?", "पीक कोणत्या वाढीच्या टप्प्यात आहे?", "पिकावर कोणती लक्षणे दिसत आहेत?", "किती क्षेत्रात समस्या आहे?", "समस्या कधीपासून आहे?"],
    "pa-IN": ["ਕਿਰਪਾ ਕਰਕੇ ਫਸਲ ਦਾ ਨਾਮ ਦੱਸੋ.", "ਫਸਲ ਕਦੋਂ ਬੀਜੀ ਗਈ ਸੀ?", "ਫਸਲ ਕਿਸ ਵਿਕਾਸ ਪੜਾਅ ਵਿੱਚ ਹੈ?", "ਫਸਲ ਵਿੱਚ ਕੀ ਲੱਛਣ ਦਿਖ ਰਹੇ ਹਨ?", "ਕਿੰਨੇ ਖੇਤਰ ਵਿੱਚ ਸਮੱਸਿਆ ਹੈ?", "ਸਮੱਸਿਆ ਕਦੋਂ ਤੋਂ ਹੈ?"],
    "ta-IN": ["தயவுசெய்து பயிரின் பெயரைச் சொல்லுங்கள்.", "பயிரை எப்போது விதைத்தீர்கள்?", "பயிர் எந்த வளர்ச்சி நிலையில் உள்ளது?", "பயிரில் என்ன அறிகுறிகள் தெரிகின்றன?", "எத்தனை பரப்பளவில் பிரச்சனை உள்ளது?", "பிரச்சனை எப்போது முதல் உள்ளது?"],
    "te-IN": ["దయచేసి పంట పేరు చెప్పండి.", "పంట ఎప్పుడు విత్తారు?", "పంట ఏ పెరుగుదల దశలో ఉంది?", "పంటలో ఏమి లక్షణాలు కనిపిస్తున్నాయి?", "ఎంత విస్తీర్ణంలో సమస్య ఉంది?", "సమస్య ఎప్పటి నుండి ఉంది?"]
  };
  const q = questions[code];
  if (!report.crop) return q[0];
  if (!report.sowing_date && !report.sowing_date_text) return q[1];
  if (!report.growth_stage) return q[2];
  if (!report.symptom) return q[3];
  if (!report.area_affected) return q[4];
  if (!report.since_when) return q[5];
  return null;
}

export async function processTranscript(sessionId: string, transcript: string, languageCode = "hi-IN", correctionField?: string) {
  const report = sessions.get(sessionId) || newReport(sessionId);
  report.language = normalizeLanguageCode(languageCode);
  report.transcript = `${report.transcript ? `${report.transcript} ` : ""}${transcript}`.trim();

  try {
    const extracted = await extractReport(transcript, report, correctionField);
    mergeMentioned(report, extracted, correctionField);
  } catch (error) {
    console.error("Evon field extraction failed; using deterministic extraction.");
  }
  deterministicExtraction(transcript, report, correctionField);
  if (correctionField) {
    report.field_confirmations[correctionField] = false;
    if (correctionField === "growth_stage") report.growth_stage_inferred = false;
  }
  return report;
}
