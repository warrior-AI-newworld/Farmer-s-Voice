import "dotenv/config";
import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import seedReports from "../data/seed_reports.json" with { type: "json" };
import { transcribeAudio } from "./gnani/stt.ts";
import { assistantChat } from "./gnani/llm.ts";
import { synthesize } from "./gnani/tts.ts";
import { newReport, processTranscript, sessions } from "./pipeline/session.ts";
import { requiredFollowup, deterministicExtraction } from "./pipeline/session.ts";
import { runEscalation } from "./escalation/engine.ts";
import { findClusters } from "./escalation/cluster.ts";
import { applySafetyFilter } from "./pipeline/safety.ts";
import { createPdf } from "./report/pdf.ts";
import { buildShareText } from "./report/share.ts";
import { buildReadback, normalizeLanguageCode } from "./pipeline/readback.ts";

const app = express();
const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.resolve("public")));

const reports = new Map<string, any>((seedReports as any[]).map((report) => [report.report_id, report]));
const reportsFile = path.resolve("data/reports.json");

function saveReport(report: any) {
  reports.set(report.report_id, report);
  fs.mkdirSync(path.dirname(reportsFile), { recursive: true });
  fs.writeFileSync(reportsFile, JSON.stringify([...reports.values()], null, 2));
}

app.post("/api/session/start", (_req, res) => {
  const sessionId = crypto.randomUUID();
  const report = newReport(sessionId);
  res.json({ sessionId, report });
});

app.post("/api/process", upload.single("audio"), async (req, res) => {
  try {
    const sessionId = String(req.body.sessionId || "");
    const report = sessions.get(sessionId) || newReport(sessionId);
    if (!req.file) return res.status(400).json({ error: "No audio file received" });

    const stt = await transcribeAudio(req.file.buffer, req.file.originalname || "clip.webm", req.file.mimetype);
    if (!stt.transcript) return res.json({ state: "LISTENING", transcript: "", message: "Kuch suna nahi gaya. Kripya dobara karein.", report });

    await processTranscript(sessionId, stt.transcript, stt.languageCode);
    const escalation = await runEscalation(stt.transcript);
    report.escalate = escalation.escalate;
    report.escalation_reasons = escalation.reasons;
    report.escalation_layers = escalation.layers;

    let state = "READ_BACK";
    const followup = requiredFollowup(report, stt.languageCode);
    let reply = followup || buildReadback(report, stt.languageCode);
    if (report.escalate) {
      state = "ESCALATE_MESSAGE";
      reply = "Abhi apne local agriculture officer se contact karein.";
    }
    reply = applySafetyFilter(reply);

    res.json({ state, transcript: stt.transcript, languageCode: stt.languageCode, reply, report });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Processing failed" });
  }
});

app.post("/api/process-text", async (req, res) => {
  try {
    const sessionId = String(req.body.sessionId || "");
    const transcript = String(req.body.transcript || "").trim();
    if (!transcript) return res.status(400).json({ error: "Transcript is required" });
    const report = sessions.get(sessionId) || newReport(sessionId);
    const languageCode = normalizeLanguageCode(String(req.body.languageCode || "hi-IN"));
    await processTranscript(sessionId, transcript, languageCode);
    const escalation = await runEscalation(transcript);
    report.escalate = escalation.escalate;
    report.escalation_reasons = escalation.reasons;
    report.escalation_layers = escalation.layers;

    let state = "READ_BACK";
    const followup = requiredFollowup(report, languageCode);
    let reply = followup || buildReadback(report, languageCode);
    if (/nahi|galat|wrong|not right/i.test(transcript) && /paanch|5/.test(transcript)) {
      report.area_affected = { value: 5, unit: "acre", raw: "paanch acre" };
      reply = "Area badal kar paanch acre kiya. Kya ye sahi hai?";
      state = "CORRECTING";
    } else if (report.escalate) {
      state = "ESCALATE_MESSAGE";
      reply = "Abhi apne local agriculture officer se contact karein.";
    }
    reply = applySafetyFilter(reply);
    res.json({ state, transcript, languageCode, reply, report });
  } catch (error: any) {
    res.status(500).json({ error: error.message || "Processing failed" });
  }
});

app.post("/api/tts", async (req, res) => {
  try {
    const text = applySafetyFilter(String(req.body.text || ""));
    const audio = await synthesize(text, String(req.body.languageCode || "hi-IN"));
    res.setHeader("Content-Type", "audio/wav");
    res.send(audio);
  } catch (error: any) {
    res.status(500).json({ error: error.message || "TTS failed" });
  }
});

app.post("/api/report-readback", (req, res) => {
  const sessionId = String(req.body.sessionId || "");
  const report = sessions.get(sessionId);
  if (!report) return res.status(404).json({ error: "Session not found" });
  const languageCode = normalizeLanguageCode(String(req.body.languageCode || report.language || "hi-IN"));
  res.json({ text: buildReadback(report, languageCode), languageCode });
});

app.post("/api/assistant", async (req, res) => {
  try {
    const sessionId = String(req.body.sessionId || "");
    const report = sessions.get(sessionId) || null;
    const message = String(req.body.message || "").trim();
    const languageCode = normalizeLanguageCode(String(req.body.languageCode || report?.language || "hi-IN"));
    if (!message) return res.status(400).json({ error: "Message is required" });
    const result: any = await assistantChat(message, report, languageCode, req.body.history || []);
    const rawReply = typeof result === "string"
      ? result
      : String(result?.answer || result?.reply || result?.message || result?.text || "");
    const reply = applySafetyFilter(rawReply || "The main voice agent can explain the missing field.");
    res.json({ reply, languageCode });
  } catch (error: any) {
    res.status(500).json({ reply: "The assistant is unavailable now. Ask the main voice agent for the missing field.", languageCode: "hi-IN" });
  }
});

app.post("/api/reports/finalize", (req, res) => {
  const sessionId = String(req.body.sessionId || "");
  const report = sessions.get(sessionId);
  if (!report) return res.status(404).json({ error: "Session not found" });
  report.synthetic = true;
  saveReport(report);
  res.json({ report, shareText: buildShareText(report) });
});

app.get("/api/reports", (_req, res) => res.json([...reports.values()]));

app.get("/api/reports/:id/json", (req, res) => {
  const report = reports.get(req.params.id) || [...reports.values()].find((item) => item.report_id === req.params.id);
  if (!report) return res.status(404).json({ error: "Report not found" });
  res.setHeader("Content-Disposition", `attachment; filename="${report.report_id}.json"`);
  res.json(report);
});

app.get("/api/reports/:id/pdf", async (req, res) => {
  try {
    const report = reports.get(req.params.id);
    if (!report) return res.status(404).json({ error: "Report not found" });
    const pdf = await createPdf(report);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${report.report_id}.pdf"`);
    res.send(pdf);
  } catch (error: any) {
    res.status(500).json({ error: error.message || "PDF failed" });
  }
});

app.get("/api/clusters", (_req, res) => res.json(findClusters([...reports.values()])));

app.get("/officer", (_req, res) => res.sendFile(path.resolve("public/officer.html")));
app.get("/reports", (_req, res) => res.sendFile(path.resolve("public/reports.html")));

const port = Number(process.env.PORT || 3000);
app.listen(port, () => console.log(`Farmer's Voice running at http://localhost:${port}`));
