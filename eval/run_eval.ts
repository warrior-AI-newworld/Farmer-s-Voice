import cases from "./cases.json" with { type: "json" };
import { deterministicEscalation, mergeEscalationState, runEscalation, uncertaintyEscalation } from "../server/escalation/engine.ts";
import { extractAreaFromText, extractDurationFromText } from "../server/pipeline/normalize.ts";
import { deterministicExtraction, mergeMentioned, newReport, sessions } from "../server/pipeline/session.ts";
import { buildReadback } from "../server/pipeline/readback.ts";
import { randomUUID } from "node:crypto";

let tp = 0, tn = 0, fp = 0, fn = 0;
let areaChecks = 0, areaCorrect = 0;
let durationChecks = 0, durationCorrect = 0;
const failures: string[] = [];

for (const [index, test] of (cases as any[]).entries()) {
  const text = test.text.toLowerCase();
  const reasons = deterministicEscalation(text);
  const escalate = reasons.length > 0 || Boolean(uncertaintyEscalation(text));

  if (escalate && test.escalate) tp++;
  else if (!escalate && !test.escalate) tn++;
  else if (escalate && !test.escalate) fp++;
  else fn++;

  if (typeof test.area === "number") {
    areaChecks++;
    const area = extractAreaFromText(text)?.value;
    if (area === test.area) areaCorrect++;
    else failures.push(`#${index + 1} area expected ${test.area}, got ${area ?? "null"}`);
  }
  if (typeof test.duration_days === "number") {
    durationChecks++;
    const duration = extractDurationFromText(text)?.days;
    if (duration === test.duration_days) durationCorrect++;
    else failures.push(`#${index + 1} duration expected ${test.duration_days}, got ${duration ?? "null"}`);
  }
  if (typeof test.escalate === "boolean" && escalate !== test.escalate) failures.push(`#${index + 1} escalation expected ${test.escalate}, got ${escalate}`);
  if (Array.isArray(test.reasons) && (reasons.length !== test.reasons.length || test.reasons.some((reason: string) => !reasons.includes(reason)))) {
    failures.push(`#${index + 1} reasons expected ${test.reasons.join(",")}, got ${reasons.join(",")}`);
  }
  if (test.uncertainty && uncertaintyEscalation(text) !== test.uncertainty) {
    failures.push(`#${index + 1} uncertainty expected ${test.uncertainty}, got ${uncertaintyEscalation(text) || "null"}`);
  }
}

const precision = tp + fp ? tp / (tp + fp) : 1;
const recall = tp + fn ? tp / (tp + fn) : 1;
console.table([{
  cases: cases.length,
  area_cases: areaChecks,
  area_accuracy: `${areaChecks ? ((areaCorrect / areaChecks) * 100).toFixed(0) : "n/a"}%`,
  duration_cases: durationChecks,
  duration_accuracy: `${durationChecks ? ((durationCorrect / durationChecks) * 100).toFixed(0) : "n/a"}%`,
  escalation_precision: `${(precision * 100).toFixed(0)}%`,
  escalation_recall: `${(recall * 100).toFixed(0)}%`,
  failures: failures.length
}]);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}

const stickyReport: any = { escalate:false, escalation_reasons:[], escalation_layers:[] };
mergeEscalationState(stickyReport, { escalate:true, reasons:["sudden_wilting"], layers:["deterministic"] });
mergeEscalationState(stickyReport, { escalate:false, reasons:[], layers:[] });
if (!stickyReport.escalate || !stickyReport.escalation_reasons.includes("sudden_wilting")) {
  console.error("Escalation state was cleared by a later non-escalating turn");
  process.exitCode = 1;
}

const gnaniKey = process.env.GNANI_API_KEY;
process.env.GNANI_API_KEY = "";
const offlineDemoResult = await runEscalation("kapas mein achanak sari fasal murjhha gai hai");
if (!offlineDemoResult.escalate || !offlineDemoResult.reasons.includes("sudden_wilting")) {
  console.error("Sudden-wilting demo did not escalate while Evon was unavailable");
  process.exitCode = 1;
}
if (gnaniKey === undefined) delete process.env.GNANI_API_KEY;
else process.env.GNANI_API_KEY = gnaniKey;

const correctedReport: any = {
  area_affected:{ value:5, unit:"acre", raw:"five acres" },
  field_confirmations:{ area_affected:true },
  crop:null,
  growth_stage:null,
  sowing_age_days:null
};
deterministicExtraction("nahi, 15 acre", correctedReport, "area_affected");
if (correctedReport.area_affected?.value !== 15 || correctedReport.field_confirmations.area_affected !== false) {
  console.error("Area correction did not replace and reset confirmation for the selected field");
  process.exitCode = 1;
}

const invalidMeasureReport: any = { area_affected:null, field_confirmations:{}, crop:"cotton" };
mergeMentioned(invalidMeasureReport, {
  area_affected:{ value:null, unit:null, raw:"sari fasal" }
});
if (invalidMeasureReport.area_affected !== null) {
  console.error("An unparseable phrase was accepted as an affected area");
  process.exitCode = 1;
}

const priceReport: any = { crop:null, growth_stage:null, sowing_age_days:null };
deterministicExtraction("the price is high", priceReport);
if (priceReport.crop === "rice") {
  console.error("The word 'price' was incorrectly extracted as the rice crop");
  process.exitCode = 1;
}

const generatedIds = new Set<string>();
for (let index = 0; index < 500; index++) {
  const sessionId = randomUUID();
  generatedIds.add(newReport(sessionId).report_id);
  sessions.delete(sessionId);
}
if (generatedIds.size !== 500) {
  console.error(`Generated ${generatedIds.size} unique report IDs from 500 sessions`);
  process.exitCode = 1;
}

for (const [language, acre, days] of [
  ["hi-IN", "एकड़", "दिन"],
  ["bn-IN", "একর", "দিন"],
  ["en-IN", "acres", "days"],
  ["gu-IN", "એકર", "દિવસ"],
  ["kn-IN", "ಎಕರೆ", "ದಿನಗಳು"],
  ["ml-IN", "ഏക്കർ", "ദിവസം"],
  ["mr-IN", "एकर", "दिवस"],
  ["pa-IN", "ਏਕੜ", "ਦਿਨ"],
  ["ta-IN", "ஏக்கர்", "நாட்கள்"],
  ["te-IN", "ఎకరాలు", "రోజులు"]
]) {
  const readback = buildReadback({
    crop:"wheat",
    area_affected:{ value:2 },
    since_when:{ days:3 }
  }, language);
  if (!readback.includes(acre) || !readback.includes(days)) {
    console.error(`Read-back units are not localized for ${language}`);
    process.exitCode = 1;
  }
}
