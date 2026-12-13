import rules from "./rules.json" with { type: "json" };
import { classifyEscalation } from "../gnani/llm.ts";

function includesAny(text: string, patterns: string[]) {
  return patterns.some((pattern) => text.includes(pattern.toLowerCase()));
}

export function deterministicEscalation(transcript: string) {
  const text = transcript.toLowerCase().replace(/[.,!?;:()[\]{}"']/g, " ").replace(/\s+/g, " ");
  return (rules as any[])
    .filter((rule) => includesAny(text, rule.symptoms) && includesAny(text, rule.scope))
    .map((rule) => rule.category);
}

export function uncertaintyEscalation(transcript: string) {
  const text = transcript.toLowerCase();
  const category = (rules as any[]).find((rule) => includesAny(text, rule.symptoms));
  if (!category || !includesAny(text, category.scope)) return null;
  return category.category;
}

export async function runEscalation(reportText: string) {
  const deterministicReasons = deterministicEscalation(reportText);
  const uncertaintyReason = uncertaintyEscalation(reportText);
  const reasons = [...deterministicReasons];
  const layers: string[] = [];
  if (deterministicReasons.length) layers.push("deterministic");
  if (uncertaintyReason && !deterministicReasons.includes(uncertaintyReason)) {
    layers.push("uncertainty");
    reasons.push(uncertaintyReason);
  }

  let llmResult: any = null;
  try {
    llmResult = await classifyEscalation(reportText);
  } catch (error) {
    console.error("Evon escalation classifier failed; failing safe to escalation.");
    return {
      escalate: true,
      reasons: [...new Set([...reasons, "classifier_unavailable_review_required"])],
      layers: [...layers, "llm_unavailable_fail_safe"],
      classifierFailed: true
    };
  }

  if (llmResult?.escalate) {
    const category = String(llmResult.category || "");
    const rule = (rules as any[]).find((item) => item.category === category);
    const hasSymptomAndScope = rule
      ? includesAny(reportText.toLowerCase(), rule.symptoms) && includesAny(reportText.toLowerCase(), rule.scope)
      : Boolean(uncertaintyReason);
    if (hasSymptomAndScope) {
      layers.push("llm");
      if (category && !reasons.includes(category)) reasons.push(category);
      else if (!category && uncertaintyReason && !reasons.includes(uncertaintyReason)) reasons.push(uncertaintyReason);
    }
  }

  return {
    escalate: reasons.length > 0,
    reasons: [...new Set(reasons)],
    layers: [...new Set(layers)],
    classifierFailed: false
  };
}

export function mergeEscalationState(report: any, result: any) {
  report.escalate = Boolean(report.escalate || result.escalate);
  report.escalation_reasons = [...new Set([...(report.escalation_reasons || []), ...(result.reasons || [])])];
  report.escalation_layers = [...new Set([...(report.escalation_layers || []), ...(result.layers || [])])];
  if (result.classifierFailed) report.escalation_classifier_failed = true;
  return report;
}
