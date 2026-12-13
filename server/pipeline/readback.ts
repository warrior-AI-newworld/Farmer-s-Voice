export function normalizeLanguageCode(languageCode?: string) {
  const code = String(languageCode || "hi-IN").toLowerCase();
  if (code.startsWith("bn")) return "bn-IN";
  if (code.startsWith("en")) return "en-IN";
  if (code.startsWith("gu")) return "gu-IN";
  if (code.startsWith("kn")) return "kn-IN";
  if (code.startsWith("ml")) return "ml-IN";
  if (code.startsWith("mr")) return "mr-IN";
  if (code.startsWith("pa")) return "pa-IN";
  if (code.startsWith("ta")) return "ta-IN";
  if (code.startsWith("te")) return "te-IN";
  return "hi-IN";
}

const labels: Record<string, { crop: string; sowing: string; stage: string; symptom: string; area: string; since: string; missing: string; value: string; confirm: string }> = {
  "hi-IN": { crop:"फसल", sowing:"बुवाई की तारीख", stage:"वृद्धि अवस्था", symptom:"लक्षण", area:"प्रभावित क्षेत्र", since:"कितने समय से", missing:"जानकारी बाकी है", value:"मिली", confirm:"क्या यह सही है?" },
  "bn-IN": { crop:"ফসল", sowing:"বপনের তারিখ", stage:"বৃদ্ধির পর্যায়", symptom:"লক্ষণ", area:"ক্ষতিগ্রস্ত এলাকা", since:"কত দিন ধরে", missing:"তথ্য বাকি আছে", value:"পেয়েছি", confirm:"এটি কি ঠিক?" },
  "en-IN": { crop:"Crop", sowing:"Sowing date", stage:"Growth stage", symptom:"Symptoms", area:"Affected area", since:"Since when", missing:"Still needed", value:"Got", confirm:"Is this correct?" },
  "gu-IN": { crop:"પાક", sowing:"વાવણી તારીખ", stage:"વૃદ્ધિ અવસ્થા", symptom:"લક્ષણો", area:"પ્રભાવિત વિસ્તાર", since:"ક્યારેથી", missing:"માહિતી બાકી છે", value:"મળી ગયું", confirm:"શું આ સાચું છે?" },
  "kn-IN": { crop:"ಬೆಳೆ", sowing:"ಬಿತ್ತನೆ ದಿನಾಂಕ", stage:"ಬೆಳವಣಿಗೆಯ ಹಂತ", symptom:"ಲಕ್ಷಣಗಳು", area:"ಪರಿಣಾಮಿತ ಪ್ರದೇಶ", since:"ಎಂದಿನಿಂದ", missing:"ಮಾಹಿತಿ ಬಾಕಿ ಇದೆ", value:"ಸಿಕ್ಕಿತು", confirm:"ಇದು ಸರಿಯೇ?" },
  "ml-IN": { crop:"വിള", sowing:"വിതച്ച ദിവസം", stage:"വളർച്ച നില", symptom:"ലക്ഷണങ്ങൾ", area:"ബാധിച്ച പ്രദേശം", since:"എപ്പോഴുമുതൽ", missing:"വിവരം ബാക്കിയുണ്ട്", value:"ലഭിച്ചു", confirm:"ഇത് ശരിയാണോ?" },
  "mr-IN": { crop:"पिक", sowing:"पेरणी तारीख", stage:"वाढीचा टप्पा", symptom:"लक्षणे", area:"प्रभावित क्षेत्र", since:"कधीपासून", missing:"माहिती बाकी आहे", value:"मिळाले", confirm:"हे बरोबर आहे का?" },
  "pa-IN": { crop:"ਫਸਲ", sowing:"ਬੀਜਣ ਦੀ ਤਰੀਖ", stage:"ਵਿਕਾਸ ਪੜਾਅ", symptom:"ਲੱਛਣ", area:"ਪ੍ਰਭਾਵਿਤ ਖੇਤਰ", since:"ਕਦੋਂ ਤੋਂ", missing:"ਜਾਣਕਾਰੀ ਬਾਕੀ ਹੈ", value:"ਮਿਲ ਗਿਆ", confirm:"ਕੀ ਇਹ ਸਹੀ ਹੈ?" },
  "ta-IN": { crop:"பயிர்", sowing:"விதைத்த தேதி", stage:"வளர்ச்சி நிலை", symptom:"அறிகுறிகள்", area:"பாதித்த பகுதி", since:"எப்போது முதல்", missing:"தகவல் தேவை", value:"கிடைத்தது", confirm:"இது சரிதானா?" },
  "te-IN": { crop:"పంట", sowing:"విత్తిన తేదీ", stage:"పెరుగుదల దశ", symptom:"లక్షణాలు", area:"ప్రభావిత ప్రాంతం", since:"ఎప్పటి నుండి", missing:"సమాచారం మిగిలింది", value:"అందింది", confirm:"ఇది సరైనదేనా?" }
};

export function buildReadback(report: any, languageCode = "hi-IN") {
  const code = normalizeLanguageCode(languageCode);
  const l = labels[code];
  if (!report.crop && !report.symptom && !report.area_affected) {
    return code === "hi-IN"
      ? "अब तक फसल या लक्षण की जानकारी नहीं मिली है। कृपया अपनी फसल की समस्या बताएं।"
      : `Crop and symptom information is still missing. ${l.confirm}`;
  }
  const area = report.area_affected?.value != null ? `${report.area_affected.value} acres` : l.missing;
  const since = report.since_when?.days != null ? `${report.since_when.days} days` : l.missing;
  const parts = [
    `${l.crop}: ${report.crop || l.missing}`,
    `${l.sowing}: ${report.sowing_date_text || report.sowing_date || l.missing}`,
    `${l.stage}: ${report.growth_stage || l.missing}`,
    `${l.symptom}: ${report.symptom || l.missing}`,
    `${l.area}: ${area}`,
    `${l.since}: ${since}`
  ];
  return `${parts.join(". ")}. ${l.confirm}`;
}
