import unitConfig from "../../data/unit_conversions.json" with { type: "json" };

const WORD_NUMBERS: Record<string, number> = {
  ek: 1, ekha: 1, one: 1, do: 2, teen: 3, paanch: 5, char: 4, chaar: 4,
  paaon: 0.25, aadha: 0.5, aadhe: 0.5, panch: 5, das: 10, ten: 10
};

function parseNumber(text: string) {
  const digit = text.match(/(\d+(?:\.\d+)?)?/);
  if (digit?.[1]) return Number(digit[1]);
  for (const [word, value] of Object.entries(WORD_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) return value;
  }
  return null;
}

export function normalizeArea(raw: string | null) {
  if (!raw) return null;
  const value = parseNumber(raw);
  if (value === null) return null;
  let unit = "acre";
  if (/bigha|बीघा/i.test(raw)) unit = "bigha";
  if (/guntha|गुंठा/i.test(raw)) unit = "guntha";
  if (/hectare|hector/i.test(raw)) unit = "hectare";
  if (/किलोमीटर|km/i.test(raw)) unit = "km";

  const acresPerUnit = (unitConfig as any)[unit]?.acres;
  return {
    value: unit === "acre" ? value : value * (acresPerUnit || 1),
    unit: "acre",
    raw,
    source_unit: unit,
    hectares: Number(((unit === "acre" ? value : value * (acresPerUnit || 1)) * 0.404686).toFixed(3)),
    caveat: unit === "bigha" || unit === "guntha"
      ? "Bigha and guntha vary by state; confirm the converted acre value."
      : null
  };
}

export function normalizeDuration(raw: string | null) {
  if (!raw) return null;
  const value = parseNumber(raw);
  if (value === null) return null;
  if (/month|mahine|महीने/i.test(raw)) return { days: value * 30, raw };
  if (/week|hafte|हफ्ते/i.test(raw)) return { days: value * 7, raw };
  return { days: value, raw };
}
