export function buildShareText(report: any) {
  const line = (label: string, value: any) => `${label}: ${value ?? "-"}`;
  return [
    `Farmer's Voice Report ${report.report_id}`,
    line("Crop", report.crop),
    line("Sowing date", report.sowing_date_text || report.sowing_date),
    line("Growth stage", report.growth_stage),
    line("Symptom", report.symptom),
    line("Area", report.area_affected?.raw || report.area_affected?.value),
    line("Since", report.since_when?.raw || report.since_when?.days),
    report.escalate ? "ESCALATION: Contact your local agriculture officer now." : "Not escalated.",
    `Transcript: ${report.transcript}`
  ].join("\n");
}
