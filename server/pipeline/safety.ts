const BLOCKED_PATTERNS = [
  /\bspray\b/i, /\b(dose|dosage)\b/i, /\bmg\/?l\b/i, /\bml\/?l\b/i,
  /\bper\s+(lit(re|er)|acre)\b/i, /\bpesticide\b/i, /\bfungicide\b/i,
  /\binsecticide\b/i, /\bchemical\b/i
];

export function applySafetyFilter(text: string) {
  if (BLOCKED_PATTERNS.some((pattern) => pattern.test(text))) {
    return "Kripya is baat ko agriculture officer se poochhein; officer aapko advice denge.";
  }
  return text;
}
