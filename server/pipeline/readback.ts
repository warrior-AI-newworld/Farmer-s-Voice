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

const localizedUnits: Record<string, { locale: string; acre: string; days: string; daysAgo: string; inferred: string; noInfo: string }> = {
  "hi-IN": { locale:"hi-IN", acre:"एकड़", days:"दिन", daysAgo:"दिन पहले", inferred:"अनुमानित; कृपया पुष्टि करें", noInfo:"अभी तक फसल या लक्षण की जानकारी नहीं मिली है। कृपया फसल की समस्या बताएं।" },
  "bn-IN": { locale:"bn-IN", acre:"একর", days:"দিন", daysAgo:"দিন আগে", inferred:"অনুমান করা হয়েছে; নিশ্চিত করুন", noInfo:"এখনও ফসল বা লক্ষণের তথ্য পাওয়া যায়নি। অনুগ্রহ করে ফসলের সমস্যাটি বলুন।" },
  "en-IN": { locale:"en-IN", acre:"acres", days:"days", daysAgo:"days ago", inferred:"inferred; please confirm", noInfo:"I haven't received crop or symptom details yet. Please describe the crop problem." },
  "gu-IN": { locale:"gu-IN", acre:"એકર", days:"દિવસ", daysAgo:"દિવસ પહેલાં", inferred:"અનુમાનિત; કૃપા કરીને ખાતરી કરો", noInfo:"હજી પાક અથવા લક્ષણની માહિતી મળી નથી. કૃપા કરીને પાકની સમસ્યા જણાવો." },
  "kn-IN": { locale:"kn-IN", acre:"ಎಕರೆ", days:"ದಿನಗಳು", daysAgo:"ದಿನಗಳ ಹಿಂದೆ", inferred:"ಅಂದಾಜು; ದಯವಿಟ್ಟು ಖಚಿತಪಡಿಸಿ", noInfo:"ಬೆಳೆ ಅಥವಾ ಲಕ್ಷಣದ ಮಾಹಿತಿ ಇನ್ನೂ ಸಿಕ್ಕಿಲ್ಲ. ದಯವಿಟ್ಟು ಬೆಳೆಯ ಸಮಸ್ಯೆಯನ್ನು ತಿಳಿಸಿ." },
  "ml-IN": { locale:"ml-IN", acre:"ഏക്കർ", days:"ദിവസം", daysAgo:"ദിവസം മുമ്പ്", inferred:"അനുമാനിച്ചത്; ദയവായി സ്ഥിരീകരിക്കുക", noInfo:"വിളയുടെയോ ലക്ഷണങ്ങളുടെയോ വിവരം ലഭിച്ചിട്ടില്ല. ദയവായി വിളയുടെ പ്രശ്നം പറയുക." },
  "mr-IN": { locale:"mr-IN", acre:"एकर", days:"दिवस", daysAgo:"दिवसांपूर्वी", inferred:"अंदाज; कृपया खात्री करा", noInfo:"पिकाची किंवा लक्षणांची माहिती अजून मिळाली नाही. कृपया पिकाची समस्या सांगा." },
  "pa-IN": { locale:"pa-IN", acre:"ਏਕੜ", days:"ਦਿਨ", daysAgo:"ਦਿਨ ਪਹਿਲਾਂ", inferred:"ਅੰਦਾਜ਼ਾ; ਕਿਰਪਾ ਕਰਕੇ ਪੁਸ਼ਟੀ ਕਰੋ", noInfo:"ਫਸਲ ਜਾਂ ਲੱਛਣਾਂ ਦੀ ਜਾਣਕਾਰੀ ਅਜੇ ਨਹੀਂ ਮਿਲੀ। ਕਿਰਪਾ ਕਰਕੇ ਫਸਲ ਦੀ ਸਮੱਸਿਆ ਦੱਸੋ।" },
  "ta-IN": { locale:"ta-IN", acre:"ஏக்கர்", days:"நாட்கள்", daysAgo:"நாட்களுக்கு முன்பு", inferred:"கணிக்கப்பட்டது; உறுதிப்படுத்தவும்", noInfo:"பயிர் அல்லது அறிகுறி விவரம் இன்னும் கிடைக்கவில்லை. பயிர் பிரச்சனையைச் சொல்லுங்கள்." },
  "te-IN": { locale:"te-IN", acre:"ఎకరాలు", days:"రోజులు", daysAgo:"రోజుల క్రితం", inferred:"అంచనా; దయచేసి నిర్ధారించండి", noInfo:"పంట లేదా లక్షణాల వివరాలు ఇంకా అందలేదు. దయచేసి పంట సమస్యను చెప్పండి." }
};

const escalationMessages: Record<string, string> = {
  "hi-IN": "कृपया अभी अपने स्थानीय कृषि अधिकारी से संपर्क करें।",
  "bn-IN": "অনুগ্রহ করে এখনই আপনার স্থানীয় কৃষি কর্মকর্তার সঙ্গে যোগাযোগ করুন।",
  "en-IN": "Please contact your local agriculture officer now.",
  "gu-IN": "કૃપા કરીને હમણાં જ તમારા સ્થાનિક કૃષિ અધિકારીનો સંપર્ક કરો.",
  "kn-IN": "ದಯವಿಟ್ಟು ಈಗಲೇ ನಿಮ್ಮ ಸ್ಥಳೀಯ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.",
  "ml-IN": "ദയവായി ഇപ്പോൾ തന്നെ നിങ്ങളുടെ പ്രാദേശിക കൃഷി ഉദ്യോഗസ്ഥനെ ബന്ധപ്പെടുക.",
  "mr-IN": "कृपया आत्ताच आपल्या स्थानिक कृषी अधिकाऱ्यांशी संपर्क साधा.",
  "pa-IN": "ਕਿਰਪਾ ਕਰਕੇ ਹੁਣੇ ਆਪਣੇ ਸਥਾਨਕ ਖੇਤੀਬਾੜੀ ਅਧਿਕਾਰੀ ਨਾਲ ਸੰਪਰਕ ਕਰੋ।",
  "ta-IN": "தயவுசெய்து இப்போதே உங்கள் உள்ளூர் வேளாண்மை அதிகாரியைத் தொடர்பு கொள்ளுங்கள்.",
  "te-IN": "దయచేసి ఇప్పుడే మీ స్థానిక వ్యవసాయ అధికారిని సంప్రదించండి."
};

export function buildEscalationMessage(languageCode?: string) {
  return escalationMessages[normalizeLanguageCode(languageCode)];
}

export function buildReadback(report: any, languageCode = "hi-IN") {
  const code = normalizeLanguageCode(languageCode);
  const l = labels[code];
  const units = localizedUnits[code];
  if (!report.crop && !report.symptom && !report.area_affected) {
    return units.noInfo;
  }
  const formatNumber = (value: number) => new Intl.NumberFormat(units.locale, { maximumFractionDigits:2 }).format(value);
  const area = report.area_affected?.value != null ? `${formatNumber(report.area_affected.value)} ${units.acre}` : l.missing;
  const since = report.since_when?.days != null ? `${formatNumber(report.since_when.days)} ${units.days}` : l.missing;
  const sowing = report.sowing_age_days != null
    ? `${formatNumber(report.sowing_age_days)} ${units.daysAgo}`
    : report.sowing_date_text || report.sowing_date || l.missing;
  const stage = report.growth_stage_inferred
    ? `${report.growth_stage} (${units.inferred})`
    : report.growth_stage || l.missing;
  const parts = [
    `${l.crop}: ${report.crop || l.missing}`,
    `${l.sowing}: ${sowing}`,
    `${l.stage}: ${stage}`,
    `${l.symptom}: ${report.symptom || l.missing}`,
    `${l.area}: ${area}`,
    `${l.since}: ${since}`
  ];
  return `${parts.join(". ")}. ${l.confirm}`;
}
