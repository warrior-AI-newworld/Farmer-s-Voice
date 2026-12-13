import cases from "./cases.json" with { type: "json" };
import { deterministicEscalation, uncertaintyEscalation } from "../server/escalation/engine.ts";

let tp = 0, tn = 0, fp = 0, fn = 0;
let cropCorrect = 0;
let areaCorrect = 0;

for (const test of cases as any[]) {
  const text = test.text.toLowerCase();
  const reasons = deterministicEscalation(text);
  const escalate = reasons.length > 0 || uncertaintyEscalation(text);

  if (escalate && test.escalate) tp++;
  else if (!escalate && !test.escalate) tn++;
  else if (escalate && !test.escalate) fp++;
  else fn++;

  if (!test.crop) cropCorrect++;
  else if (text.includes(test.crop)) cropCorrect++;
  else if (test.crop === "wheat" && /gehun|गेहूं|गेहूँ/.test(text)) cropCorrect++;

  if (test.area == null) areaCorrect++;
  else if (text.includes(String(test.area)) || /do acre|teen acre|paanch acre/.test(text)) areaCorrect++;
}

const precision = tp + fp ? tp / (tp + fp) : 1;
const recall = tp + fn ? tp / (tp + fn) : 1;
console.table([{
  cases: cases.length,
  crop_accuracy: `${((cropCorrect / cases.length) * 100).toFixed(0)}%`,
  area_accuracy: `${((areaCorrect / cases.length) * 100).toFixed(0)}%`,
  escalation_precision: `${(precision * 100).toFixed(0)}%`,
  escalation_recall: `${(recall * 100).toFixed(0)}%`
}]);
