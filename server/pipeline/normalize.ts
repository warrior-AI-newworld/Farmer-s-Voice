import unitConfig from "../../data/unit_conversions.json" with { type: "json" };

const NUMBER_WORDS = new Map<string, number>([
  ["one", 1], ["ek", 1], ["ekha", 1], ["एक", 1], ["এক", 1], ["એક", 1], ["ಒಂದು", 1], ["ഒന്ന്", 1], ["एक", 1], ["ਇੱਕ", 1], ["ஒன்று", 1], ["ఒకటి", 1],
  ["two", 2], ["do", 2], ["दो", 2], ["দুই", 2], ["બે", 2], ["ಎರಡು", 2], ["രണ്ട്", 2], ["दोन", 2], ["ਦੋ", 2], ["இரண்டு", 2], ["రెండు", 2],
  ["three", 3], ["teen", 3], ["तीन", 3], ["তিন", 3], ["ત્રણ", 3], ["ಮೂರು", 3], ["മൂന്ന്", 3], ["ਤਿੰਨ", 3], ["மூன்று", 3], ["మూడు", 3],
  ["four", 4], ["char", 4], ["chaar", 4], ["चार", 4], ["চার", 4], ["ચાર", 4], ["ನಾಲ್ಕು", 4], ["നാല്", 4], ["ਚਾਰ", 4], ["நான்கு", 4], ["నాలుగు", 4],
  ["five", 5], ["paanch", 5], ["panch", 5], ["पांच", 5], ["पाँच", 5], ["পাঁচ", 5], ["પાંચ", 5], ["ಐದು", 5], ["അഞ്ച്", 5], ["पाच", 5], ["ਪੰਜ", 5], ["ஐந்து", 5], ["ఐదు", 5],
  ["ten", 10], ["das", 10], ["दस", 10], ["দশ", 10], ["દસ", 10], ["ಹತ್ತು", 10], ["പത്ത്", 10], ["दहा", 10], ["ਦਸ", 10], ["பத்து", 10], ["పది", 10],
  ["half", 0.5], ["aadha", 0.5], ["aadhe", 0.5], ["आधा", 0.5], ["અડધો", 0.5], ["ಅರ್ಧ", 0.5], ["പകുതി", 0.5], ["अर्धा", 0.5], ["ਅੱਧਾ", 0.5], ["அரை", 0.5], ["సగం", 0.5]
]);

const UNIT_ALIASES: Record<string, string[]> = {
  acre: ["acre", "acres", "एकड़", "એકર", "ಎಕರೆ", "ഏക്കർ", "एकर", "ਏਕੜ", "ஏக்கர்", "ఎకరం"],
  hectare: ["hectare", "hectares", "हेक्टेयर", "હેક્ટર", "ಹೆಕ್ಟೇರ್", "ഹെക്ടർ", "हेक्टर", "ਹੈਕਟੇਅਰ", "ஹெக்டேர்", "హెక్టారు"],
  bigha: ["bigha", "बीघा", "বিঘা", "વીઘા", "ಬೀಘಾ", "ബിഘ", "बिघा", "ਬਿੱਘਾ", "பீகா", "బీఘా"],
  guntha: ["guntha", "gunta", "गुंठा", "গুঠা", "ગુંઠા", "ಗುಂಟೆ", "ഗുണ്ട", "गुंठा", "ਗੁੰਠਾ", "குண்டா", "గుంట"],
  day: ["day", "days", "din", "दिन", "দিন", "દિવસ", "ದಿನ", "ദിവസം", "दिवस", "ਦਿਨ", "நாள்", "రోజు"],
  week: ["week", "weeks", "hafte", "hafta", "हफ्ते", "हफ्ता", "सप्ताह", "সপ্তাহ", "અઠવાડિયું", "ವಾರ", "ವಾರಗಳು", "ಆഴ്ച", "ആഴ്ച", "आठवडा", "आठवडे", "ਹਫ਼ਤਾ", "ਹਫ਼ਤੇ", "வாரம்", "வாரங்கள்", "వారం", "వారాలు"],
  month: ["month", "months", "mahina", "mahine", "महीना", "महीने", "মাস", "મહિનો", "ತಿಂಗಳು", "മാസം", "महिना", "ਮਹੀਨਾ", "மாதம்", "నెల"]
};

const DIGIT_RANGES = [
  0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66,
  0x0be6, 0x0c66, 0x0ce6, 0x0d66
];

function normalizeDigits(value: string) {
  return [...value].map((character) => {
    const code = character.codePointAt(0) || 0;
    for (const start of DIGIT_RANGES) {
      if (code >= start && code <= start + 9) return String(code - start);
    }
    return character;
  }).join("");
}

function tokensOf(value: string) {
  return normalizeDigits(value.toLowerCase()).match(/[\p{L}\p{M}\p{N}.]+/gu) || [];
}

export function parseNumber(text: string): number | null {
  const tokens = tokensOf(text);
  for (const token of tokens) {
    if (/^\d+(?:\.\d+)?$/.test(token)) return Number(token);
    const known = NUMBER_WORDS.get(token);
    if (known !== undefined) return known;
  }
  return null;
}

function findUnit(tokens: string[], allowed: string[]) {
  for (let index = 0; index < tokens.length; index++) {
    if (allowed.includes(tokens[index])) return { index, unit: Object.entries(UNIT_ALIASES).find(([, aliases]) => aliases.includes(tokens[index]))?.[0] };
  }
  return null;
}

export function extractMeasure(transcript: string, type: "area" | "duration") {
  const tokens = tokensOf(transcript);
  const units = type === "area" ? ["acre", "hectare", "bigha", "guntha"] : ["day", "week", "month"];
  const aliases = units.flatMap((unit) => UNIT_ALIASES[unit]);
  const found = findUnit(tokens, aliases);
  if (!found || found.unit === undefined) return null;

  const start = Math.max(0, found.index - 3);
  for (let index = found.index - 1; index >= start; index--) {
    const value = parseNumber(tokens[index]);
    if (value !== null) {
      return { value, unit: found.unit, raw: tokens.slice(index, found.index + 1).join(" ") };
    }
  }
  return null;
}

export function normalizeArea(raw: string | null) {
  if (!raw) return null;
  const measure = extractMeasure(raw, "area");
  const value = measure?.value ?? parseNumber(raw);
  if (value === null) return null;
  const unit = measure?.unit || "acre";
  const acresPerUnit = (unitConfig as Record<string, { acres: number }>)[unit]?.acres || 1;
  const acres = unit === "acre" ? value : value * acresPerUnit;
  return {
    value: Number(acres.toFixed(3)),
    unit: "acre",
    raw,
    source_unit: unit,
    hectares: Number((acres * 0.404686).toFixed(3)),
    caveat: unit === "bigha" || unit === "guntha"
      ? "Bigha and guntha vary by state; confirm the converted acre value."
      : null
  };
}

export function normalizeDuration(raw: string | null) {
  if (!raw) return null;
  const measure = extractMeasure(raw, "duration");
  const value = measure?.value ?? parseNumber(raw);
  if (value === null) return null;
  const unit = measure?.unit;
  const days = unit === "month" ? value * 30 : unit === "week" ? value * 7 : value;
  return { days: Number(days.toFixed(2)), raw };
}

export function extractAreaFromText(text: string) {
  const measure = extractMeasure(text, "area");
  return measure ? normalizeArea(measure.raw) : null;
}

export function extractDurationFromText(text: string) {
  const measure = extractMeasure(text, "duration");
  return measure ? normalizeDuration(measure.raw) : null;
}
