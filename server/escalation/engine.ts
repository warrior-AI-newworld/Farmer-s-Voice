import rules from "./rules.json" with { type: "json" };
import { classifyEscalation } from "../gnani/llm.ts";

export function deterministicEscalation(transcript: string) {
  const text = transcript.toLowerCase();
  const reasons: string[] = [];
  for (const rule of rules as any[]) {
    if (rule.patterns.some((pattern: string) => text.includes(pattern.toLowerCase()))) reasons.push(rule.category);
  }
  return reasons;
}

export function uncertaintyEscalation(transcript: string) {
  const text = transcript.toLowerCase();
  const spread = /(whole|entire|everywhere|all plants|poora khet|pura khet|sab jagah|all over|achanak|suddenly|overnight)/i.test(text);
  const symptom = /(yellow|peel|peela|wilting|wilt|keet|insect|pest|swarm|murrh|sukh|dry)/i.test(text);
  return spread && symptom;
}

export async function runEscalation(transcript: string) {
  const layers: string[] = [];
  const reasons = deterministicEscalation(transcript);
  if (reasons.length) layers.push("deterministic");

  if (uncertaintyEscalation(transcript)) {
    layers.push("uncertainty");
    if (!reasons.includes("widespread_yellowing")) reasons.push("widespread_yellowing");
  }

  let llmResult: any = null;
  try {
    llmResult = await classifyEscalation(transcript);
  } catch {
    llmResult = null;
  }
  if (llmResult?.escalate) {
    layers.push("llm");
    if (llmResult.category && !reasons.includes(llmResult.category)) reasons.push(llmResult.category);
  }

  return { escalate: reasons.length > 0 || Boolean(llmResult?.escalate), reasons: [...new Set(reasons)], layers };
}
