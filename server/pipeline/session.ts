import { extractReport, classifyEscalation } from "../gnani/llm.ts";
import { normalizeArea, normalizeDuration } from "./normalize.ts";
import { normalizeLanguageCode } from "./readback.ts";

export type Report = any;
export const sessions = new Map<string, Report>();

export function newReport(sessionId: string): Report {
  const now = new Date();
  const report = {
    report_id: `FV-${now.toISOString().slice(0, 10).replaceAll("-", "")}-${sessionId.slice(-4).toUpperCase()}`,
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
    transcript: "",
    audio_clip_ref: null
  };
  sessions.set(sessionId, report);
  return report;
}

function mergeMentioned(report: Report, extracted: any) {
  for (const key of ["crop", "sowing_date", "sowing_date_text", "growth_stage", "symptom", "symptom_category", "language"]) {
    if (extracted?.[key] !== undefined && extracted[key] !== null) report[key] = extracted[key];
  }
  if (extracted?.farmer && typeof extracted.farmer === "object") {
    report.farmer = { ...report.farmer, ...Object.fromEntries(Object.entries(extracted.farmer).filter(([, v]) => v !== null)) };
  }
  if (extracted?.area_affected?.raw) report.area_affected = normalizeArea(extracted.area_affected.raw) || extracted.area_affected;
  if (extracted?.since_when?.raw) report.since_when = normalizeDuration(extracted.since_when.raw) || extracted.since_when;
  if (extracted?.field_confidence) report.field_confidence = { ...report.field_confidence, ...extracted.field_confidence };
}

export function deterministicExtraction(transcript: string, report: Report) {
  const t = transcript.toLowerCase();
  if (/wheat|gehun|गेहूं|गेहूँ/.test(t)) report.crop = "wheat";
  if (/rice|dhan|धान/.test(t)) report.crop = "rice";
  if (/cotton|kapas|कपास/.test(t)) report.crop = "cotton";

  const area = t.match(/(do|teen|paanch|paanch|char|chaar|das|aadha|[0-9]+(?:\.[0-9]+)?)\s+(acre|bigha|guntha|hectare)/i);
  if (area) report.area_affected = normalizeArea(area[0]);

  const duration = t.match(/(teen|do|paanch|paanch|das|[0-9]+)\s+(hafte|weeks?|din|days?|mahine|month)/i);
  if (duration) report.since_when = normalizeDuration(duration[0]);

  if (/peela|peele|yellow|पीला|पीले/.test(t)) {
    report.symptom = "leaves yellowing";
    report.symptom_category = "widespread_yellowing";
  }
  if (/wilting|wilts?|murr?zh|सूख|सड़/.test(t)) {
    report.symptom = "sudden wilting";
    report.symptom_category = "sudden_wilting";
  }
  if (/swarm|insects|bugs|कीट|किताब/.test(t)) {
    report.symptom = "large insect swarm";
    report.symptom_category = "pest_swarm";
  }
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

export async function processTranscript(sessionId: string, transcript: string, languageCode = "hi-IN") {
  const report = sessions.get(sessionId) || newReport(sessionId);
  report.language = normalizeLanguageCode(languageCode);
  report.transcript = `${report.transcript ? `${report.transcript} ` : ""}${transcript}`.trim();

  try {
    const extracted = await extractReport(transcript, report);
    mergeMentioned(report, extracted);
  } catch (error) {
    // Deterministic extraction keeps the demo usable if Evon is unavailable.
  }
  deterministicExtraction(transcript, report);
  return report;
}
