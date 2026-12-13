import "dotenv/config";
import express from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import seedReports from "../data/seed_reports.json" with { type: "json" };
import { transcribeAudio } from "./gnani/stt.ts";
import { assistantChat } from "./gnani/llm.ts";
import { synthesize } from "./gnani/tts.ts";
import { newReport, processTranscript, sessions } from "./pipeline/session.ts";
import { requiredFollowup } from "./pipeline/session.ts";
import { mergeEscalationState, runEscalation } from "./escalation/engine.ts";
import { findClusters } from "./escalation/cluster.ts";
import { applySafetyFilter } from "./pipeline/safety.ts";
import { createPdf } from "./report/pdf.ts";
import { buildShareText } from "./report/share.ts";
import { buildEscalationMessage, buildReadback, normalizeLanguageCode } from "./pipeline/readback.ts";

const app = express();
const upload = multer({ limits: { fileSize: 5 * 1024 * 1024 } });
const accessCode = String(process.env.APP_ACCESS_CODE || "");
const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const localHosts = new Set(["127.0.0.1", "localhost", "::1"]);
if ((!localHosts.has(host) || process.env.NODE_ENV === "production") && accessCode.length < 16) {
  throw new Error("Set APP_ACCESS_CODE to a random value of at least 16 characters before public startup");
}
const expectedAccessCodeHash = accessCode ? createHash("sha256").update(accessCode).digest() : null;
const accessSessions = new Map<string, number>();
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const accessSessionLifetime = 8 * 60 * 60 * 1000;

function isAuthorized(req: express.Request) {
  const token = String(req.headers.cookie || "").split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("fv_access="))
    ?.slice("fv_access=".length);
  if (!token) return false;
  const expiresAt = accessSessions.get(token);
  if (!expiresAt) return false;
  if (expiresAt <= Date.now()) {
    accessSessions.delete(token);
    return false;
  }
  return true;
}

function takeRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(key, bucket);
  }
  if (bucket.count >= limit) return Math.ceil((bucket.resetAt - now) / 1000);
  bucket.count++;
  if (rateBuckets.size > 5000) {
    for (const [bucketKey, value] of rateBuckets) {
      if (value.resetAt <= now) rateBuckets.delete(bucketKey);
    }
    while (rateBuckets.size > 5000) {
      const oldest = rateBuckets.keys().next().value;
      if (!oldest) break;
      rateBuckets.delete(oldest);
    }
  }
  return 0;
}

const apiRateLimits = [
  { method:"POST", path:"/api/auth/login", name:"login", limit:5, windowMs:15 * 60 * 1000 },
  { method:"POST", path:"/api/process", name:"audio", limit:8, windowMs:60 * 1000 },
  { method:"POST", path:"/api/process-text", name:"text", limit:12, windowMs:60 * 1000 },
  { method:"POST", path:"/api/tts", name:"tts", limit:15, windowMs:60 * 1000 },
  { method:"POST", path:"/api/assistant", name:"assistant", limit:15, windowMs:60 * 1000 },
  { method:"POST", path:"/api/session/start", name:"session", limit:15, windowMs:60 * 1000 },
  { method:"POST", path:"/api/reports/finalize", name:"finalize", limit:10, windowMs:60 * 1000 },
  { method:"GET", path:"/api/config", name:"config", limit:60, windowMs:60 * 1000 }
];

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.resolve("public")));
app.use("/api", (req, res, next) => {
  const pathname = req.originalUrl.split("?")[0];
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const rule = apiRateLimits.find((item) => item.method === req.method && item.path === pathname);
  if (rule) {
    const retryAfter = takeRateLimit(`${rule.name}:${ip}`, rule.limit, rule.windowMs);
    if (retryAfter) {
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({ error: "Too many requests. Please try again later." });
    }
  }
  if (pathname === "/api/config" || pathname === "/api/auth/login" || !accessCode) return next();
  if (!isAuthorized(req)) return res.status(401).json({ error: "Enter the app access code to continue." });
  next();
});

const reportsFile = path.resolve("data/reports.json");
const seedReportsWithRecentDates = (seedReports as any[]).map((report, index) => ({
  ...report,
  created_at: new Date(Date.now() - index * 24 * 60 * 60 * 1000).toISOString()
}));
const reports = new Map<string, any>(seedReportsWithRecentDates.map((report) => [report.report_id, report]));
const syntheticSeedIds = new Set(seedReportsWithRecentDates.map((report) => String(report.report_id)));

if (fs.existsSync(reportsFile)) {
  try {
    const savedReports = JSON.parse(fs.readFileSync(reportsFile, "utf8"));
    if (!Array.isArray(savedReports)) throw new Error("Saved report file must contain an array");
    for (const report of savedReports) {
      if (report?.report_id) {
        const id = String(report.report_id);
        const loadedReport = syntheticSeedIds.has(id)
          ? { ...report, created_at: reports.get(id)?.created_at || report.created_at }
          : report;
        reports.set(id, loadedReport);
      }
    }
  } catch (error) {
    console.error("Could not load persisted reports.json; continuing with synthetic seed reports.", error);
  }
}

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

app.post("/api/auth/login", (req, res) => {
  if (!expectedAccessCodeHash) return res.status(400).json({ error: "App access-code authentication is not configured." });
  const suppliedHash = createHash("sha256").update(String(req.body.code || "")).digest();
  if (!timingSafeEqual(expectedAccessCodeHash, suppliedHash)) {
    return res.status(401).json({ error: "Incorrect access code." });
  }
  const now = Date.now();
  for (const [token, expiresAt] of accessSessions) {
    if (expiresAt <= now) accessSessions.delete(token);
  }
  const token = randomBytes(32).toString("hex");
  accessSessions.set(token, now + accessSessionLifetime);
  const cookie = [
    `fv_access=${token}`,
    "HttpOnly",
    "SameSite=Strict",
    "Path=/",
    `Max-Age=${Math.floor(accessSessionLifetime / 1000)}`
  ];
  if (process.env.NODE_ENV === "production") cookie.push("Secure");
  res.setHeader("Set-Cookie", cookie.join("; "));
  res.json({ authenticated: true });
});

app.post("/api/process", upload.single("audio"), async (req, res) => {
  try {
    const sessionId = String(req.body.sessionId || "");
    if (!sessionId) return res.status(400).json({ error: "Session ID is required" });
    const report = sessions.get(sessionId);
    if (!report) return res.status(404).json({ error: "Session not found" });
    if (!req.file) return res.status(400).json({ error: "No audio file received" });

    const requestedLanguage = String(req.body.languageCode || "auto");
    const correctionField = String(req.body.correctionField || "");
    if (correctionField && !["crop", "sowing_date", "growth_stage", "symptom", "area_affected", "since_when"].includes(correctionField)) {
      return res.status(400).json({ error: "Unknown correction field" });
    }
    const stt = await transcribeAudio(req.file.buffer, req.file.originalname || "clip.wav", req.file.mimetype, requestedLanguage);
    if (!stt.transcript) return res.json({
      state: "LISTENING",
      transcript: "",
      message: "No speech was detected. Please try again.",
      reply: "No speech was detected. Please try again.",
      languageCode: stt.languageCode,
      report
    });

    await processTranscript(sessionId, stt.transcript, stt.languageCode, correctionField || undefined);
    const escalation = await runEscalation(report.transcript);
    mergeEscalationState(report, escalation);

    let state = "READ_BACK";
    const followup = requiredFollowup(report, stt.languageCode);
    let reply = buildReadback(report, stt.languageCode);
    if (followup) reply = `${reply} ${followup}`;
    if (report.escalate) {
      state = "ESCALATE_MESSAGE";
      reply = buildEscalationMessage(stt.languageCode);
    }
    reply = applySafetyFilter(reply);

    res.json({ state, transcript: stt.transcript, languageCode: stt.languageCode, reply, report });
  } catch (error: any) {
    if (error?.status === 429) return res.status(429).json({ error: "Speech recognition is busy. Please try again shortly." });
    console.error("Audio processing failed", error?.message || "Unknown error");
    res.status(502).json({ error: "Audio processing failed. Please try again or enter the report as text." });
  }
});

app.post("/api/process-text", async (req, res) => {
  try {
    const sessionId = String(req.body.sessionId || "");
    if (!sessionId) return res.status(400).json({ error: "Session ID is required" });
    const transcript = String(req.body.transcript || "").trim();
    if (!transcript) return res.status(400).json({ error: "Transcript is required" });
    const correctionField = String(req.body.correctionField || "");
    if (correctionField && !["crop", "sowing_date", "growth_stage", "symptom", "area_affected", "since_when"].includes(correctionField)) {
      return res.status(400).json({ error: "Unknown correction field" });
    }
    const report = sessions.get(sessionId);
    if (!report) return res.status(404).json({ error: "Session not found" });
    const languageCode = normalizeLanguageCode(String(req.body.languageCode || "hi-IN"));
    await processTranscript(sessionId, transcript, languageCode, correctionField || undefined);
    const escalation = await runEscalation(report.transcript);
    mergeEscalationState(report, escalation);

    let state = "READ_BACK";
    const followup = requiredFollowup(report, languageCode);
    let reply = buildReadback(report, languageCode);
    if (followup) reply = `${reply} ${followup}`;
    if (report.escalate) {
      state = "ESCALATE_MESSAGE";
      reply = buildEscalationMessage(languageCode);
    } else if (correctionField && report[correctionField] !== undefined) {
      reply = buildReadback(report, languageCode);
      state = "CORRECTING";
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

app.post("/api/confirm-field", (req, res) => {
  const report = sessions.get(String(req.body.sessionId || ""));
  const field = String(req.body.field || "");
  const value = field === "sowing_date" ? report?.sowing_date || report?.sowing_date_text : report?.[field];
  if (!report) return res.status(404).json({ error: "Session not found" });
  if (!["area_affected", "since_when", "growth_stage", "sowing_date", "symptom", "crop"].includes(field) || value == null || value === "") {
    return res.status(400).json({ error: "Field is not available to confirm" });
  }
  report.field_confirmations[field] = true;
  if (field === "growth_stage") report.growth_stage_inferred = false;
  res.json({ report });
});

app.get("/api/config", (req, res) => {
  const phone = String(process.env.PUBLIC_OFFICER_PHONE || "").trim();
  res.json({
    officerPhone: phone && !/00000/.test(phone) ? phone : null,
    officerPhoneNeedsVerification: !phone || /00000/.test(phone),
    accessCodeRequired: Boolean(accessCode),
    authenticated: !accessCode || isAuthorized(req)
  });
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
app.listen(port, host, () => console.log(`Farmer's Voice running at http://localhost:${port}`));
