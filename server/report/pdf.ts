import PDFDocument from "pdfkit";
import fs from "node:fs";
import path from "node:path";

export function createPdf(report: any): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const candidateFonts = [
      path.resolve("public/fonts/NotoSansDevanagari.ttf"),
      "C:\\Windows\\Fonts\\Nirmala.ttc",
      "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf",
      "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
    ];
    const font = candidateFonts.find((fontPath) => fs.existsSync(fontPath));
    if (font) doc.registerFont("Indic", font).font("Indic");
    else doc.font("Helvetica");

    doc.fontSize(18).text("Farmer's Voice - Crop Report");
    doc.moveDown(0.5).fontSize(10).text(`Report ID: ${report.report_id}`);
    doc.text(`Created: ${report.created_at}`);
    doc.moveDown();

    const bannerY = doc.y;
    doc.fillColor("#ffffff").rect(48, bannerY, 499, 42).fill(report.escalate ? "#b91c1c" : "#166534");
    doc.fillColor("#ffffff").fontSize(12)
      .text(report.escalate ? "ESCALATE - Contact your local agriculture officer now." : "ROUTINE - No outbreak escalation triggered.", 58, bannerY + 13, { width:479 });
    doc.y = bannerY + 56;
    doc.fillColor("#111111").fontSize(11);
    doc.text("Field summary");
    doc.moveDown(0.2);
    const fields = [
      ["Crop", report.crop],
      ["Sowing date", report.sowing_date_text || report.sowing_date],
      ["Growth stage", report.growth_stage],
      ["Symptoms", report.symptom],
      ["Area affected", report.area_affected?.raw || report.area_affected?.value],
      ["Since", report.since_when?.raw || report.since_when?.days],
      ["Village", report.farmer?.village],
      ["Escalation reasons", report.escalation_reasons?.join(", ") || "None"]
    ];
    for (const [label, value] of fields) doc.text(`${label}: ${value ?? "-"}`);
    doc.moveDown().fontSize(12).text("Original transcript");
    doc.fontSize(10).text(report.transcript || "-");
    doc.moveDown().fontSize(9).fillColor("#555555").text("Demo: synthetic farmer. No disease diagnosis or pesticide advice.");
    doc.end();
  });
}
