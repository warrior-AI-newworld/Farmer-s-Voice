# Farmer's Voice

A voice agent that lets a farmer **describe a crop problem out loud** (any supported Indian language, with English code-mix) and get back:

1. a **structured field report** (read back for confirmation, correctable by voice),
2. a **downloadable report file** (one-page PDF + JSON) that can be handed to an agriculture officer,
3. an **immediate escalation** ("contact your local agriculture officer now") when the description matches an outbreak sign.

Built for **HackOdisha 6.0, Gnani track, PS1 (Agriculture)**. Judges will describe crop problems live with outdoor noise playing and score **field accuracy** and **correct escalation**. **A missed escalation costs double.**

---

## Instructions for the AI coding agent

Read this whole file first. Then:

- Build **incrementally** following the milestones below. Finish and test each milestone before starting the next. Prefer a small, working end-to-end demo over a large unfinished one. The event is short.
- **Do not guess Gnani API details.** Only the facts in "Gnani platform facts" below are known. Before writing API calls, read the official Quick Start / docs (the developer pointed to app.gnani.ai/voice and the Quick Start page). Put every Gnani call behind a thin adapter (`server/gnani/`) so a wrong endpoint or payload is fixed in one place. If something is unclear, leave a clearly marked `TODO` and ask the developer.
- **Never** put the API key in frontend code or commit it. Keep it in `.env`; call Gnani only from the server.
- Explain what you build in short comments. The developer is still learning and must be able to **explain every part to the judges**.
- Ask before adding any dependency that is heavy or any big architectural change.

---

## Hard rules (violating these can disqualify the entry)

- Use the **Gnani API Platform only**. **Do NOT use Agent Builder** (entries built on it are not judged).
- Use **Gnani Prisma (STT)**, **Gnani Evon (LLM)**, **Gnani Timbre (TTS)**. Gnani Voice Cloning is optional and not needed here.
- **Synthetic farmers only.** No real names, phone numbers or locations of real people.
- **No pesticide names, doses or treatment advice. Ever.** The agent only logs, reads back, and escalates. Enforce this in the system prompt **and** with a code-level output filter (see Safety).
- Build the escalation list from a **public agri-extension guideline** and **cite it in the project README** (see "TODO for the developer").

---

## Gnani platform facts (from the problem statement PDF)

| Item | Value |
|---|---|
| Base URL | `https://api.vachana.ai` (one key and one base URL cover every model) |
| Auth | Header `X-API-Key-ID: <key>` |
| Key location | Get it at app.gnani.ai/voice. Store in `.env` as `GNANI_API_KEY` |
| STT | **Gnani Prisma v3.0**, model id `prisma-v3.0`. **Set it explicitly; the default is v2.5.** Realtime WebSocket, REST, Batch |
| LLM | **Gnani Evon v3.5**, model id `evon-v3.5`. OpenAI-compatible Chat Completions. 20+ languages incl. Odia |
| TTS | **Gnani Timbre v3.0**, model id `timbre-v3.0`. Realtime WebSocket, SSE, REST |
| STT/TTS languages | Bengali, English, Gujarati, Hindi, Kannada, Malayalam, Marathi, Punjabi, Tamil, Telugu |

Note: Odia is supported by the LLM but **not** listed for STT/TTS. Do not promise Odia voice; if the farmer speaks an unsupported language, say so politely in a supported one.

Judges test live, in any supported language, with English code-mix (e.g. "do acre", "teen hafte se").

---

## Channel and constraints

- Android phone browser or low-end device browser. **Push-to-talk**, outdoors, **wind noise**.
- Must be light: plain HTML/JS frontend (no heavy framework), large buttons, works on weak mobile networks.
- Big single "hold to talk" button, clear visual states (listening, thinking, speaking), and a text transcript shown on screen so judges can see what was heard.

---

## Suggested stack (change only with good reason)

- **Server:** Node.js + TypeScript + Express (developer already uses VS Code, JS/TS). WebSocket via `ws` if streaming STT is used.
- **Frontend:** single static page (`public/index.html` + vanilla JS), `MediaRecorder` / `AudioWorklet` for mic capture.
- **Report file:** PDF via `pdfkit` (or `puppeteer` printing an HTML template if fonts are easier). **Indic scripts need a bundled font** (e.g. Noto Sans Devanagari/Bengali/Tamil...). Keep the report fields in **English canonical form** plus the original transcript, and test the PDF with Hindi text.
- **Storage:** in-memory + a JSON file (`data/reports.json`). No database needed.
- **Config:** `.env` (never committed) and `.env.example` (committed).

---

## Core flow (state machine)

```
IDLE -> LISTENING -> TRANSCRIBING -> EXTRACTING -> (ASK_FOLLOWUP | READ_BACK)
READ_BACK -> (CONFIRMED | CORRECTING) -> FINALIZE -> (ESCALATE_MESSAGE) -> REPORT_READY
```

1. **Capture.** Farmer holds the button and speaks. Audio goes to the server.
2. **STT.** Send to Prisma (`prisma-v3.0`). Show transcript.
3. **Extract.** Evon turns the transcript (plus the current partial report) into the report JSON. It must **only update fields the farmer actually mentioned**, and mark everything else `null`.
4. **Follow-up.** If required fields are missing, ask **one short question at a time**, in the farmer's language, spoken via Timbre.
5. **Read-back.** Read the full report back in the farmer's language. Numbers are read **slowly and clearly**, and units spelled out ("do acre", two acres).
6. **Correction by voice.** "Nahi, paanch acre" updates only `area_affected` and re-reads **just the changed field** for confirmation.
7. **Escalation.** Run the escalation engine on every update (not only at the end). If triggered, interrupt and say, in the farmer's language, to contact the local agriculture officer **now**, and flag the report.
8. **Finalize.** Save the report, generate the file, show a **Download report** button and a **Share** button.

### Report schema

```json
{
  "report_id": "FV-20261213-0001",
  "created_at": "ISO-8601",
  "language": "hi",
  "farmer": { "name": null, "village": null, "district": null },
  "crop": "wheat",
  "sowing_date": "2026-11-03",
  "sowing_date_text": "about 40 days ago",
  "growth_stage": "tillering",
  "symptom": "leaves yellowing across the whole plot",
  "symptom_category": "widespread_yellowing",
  "area_affected": { "value": 2, "unit": "acre", "raw": "do acre" },
  "since_when": { "days": 21, "raw": "teen hafte se" },
  "escalate": true,
  "escalation_reasons": ["widespread_yellowing"],
  "field_confidence": { "crop": 0.95, "area_affected": 0.6 },
  "transcript": "...",
  "audio_clip_ref": null
}
```

Required fields to collect: **crop, sowing date, growth stage, symptom, area affected, since when.** (`farmer`, `village`, `district` are optional and synthetic.)

---

## Escalation engine (the part that decides the score)

A missed escalation costs double, so **optimize for recall**. A false alarm is much cheaper than a miss.

Use **three layers combined with OR**:

1. **Deterministic rules.** A configurable list in `server/escalation/rules.json`, with multilingual keywords/patterns (English, Hindi, plus the other supported languages where feasible) for each sign on the team's list. Starting categories (the developer must align them with the cited guideline):
   - leaves yellowing across the **whole plot/field**
   - **sudden wilting**
   - a **pest swarm** (insects in large numbers)
   - (add more only if the cited guideline supports them)
2. **LLM classifier.** A separate Evon call with a strict JSON output: `{"escalate": bool, "category": "...", "reason": "..."}`. Temperature low.
3. **Uncertainty rule.** If the symptom is ambiguous but mentions spread/scale words (whole field, everywhere, all plants, suddenly, overnight, "poora khet", "achanak", "sab jagah"), **escalate by default**.

`escalate = layer1 OR layer2 OR layer3`. Log which layer fired (useful for the demo and for debugging). Run escalation on **every turn**, including corrections, because a correction can change the outcome (e.g. "only a few plants" vs "whole field").

---

## Standout features (the differentiators)

These are the things most teams will not build. Implement them **after** the core works, in this order of value. Every one stays inside the guardrails (no treatment advice).

1. **Outbreak cluster radar (officer view).** Flagged reports are grouped by village/block and symptom category. If **3 or more** reports with the same category come from the same area within **7 days**, show a **cluster alert** on a simple `/officer` page (a table plus a small map-like grouping; a plain list is fine). This turns individual voice reports into an early-warning signal for officers, which is the real purpose of the problem. Seed the demo with synthetic reports so judges can see it work.
2. **Smart number and unit normalizer.** Farmers speak area in local units and number words ("do bigha", "paanch acre", "aadha acre", "guntha"). Normalize to **acres** (and show hectares) with the original phrase preserved in `raw`. Same for durations ("teen hafte se", "das din") into days. Keep conversion factors in a config file and **flag that bigha/guntha vary by state**; read back the converted value so the farmer can correct it.
3. **Confidence-aware read-back.** Only the fields the system is **unsure about** (low confidence, or numbers) get slowed-down, digit-by-digit confirmation. Confident fields are read at normal speed. This keeps the interaction short outdoors and protects exact accuracy where it matters.
4. **Growth-stage inference.** If the farmer gives crop and sowing date ("40 din pehle bowaya") but not the stage, infer the stage from a **crop-duration table** (`data/crop_stages.json`, built from the cited public source) and **confirm it by voice** instead of asking an extra question.
5. **Noise robustness.** Client side: simple noise gate / high-pass filter, record mono 16 kHz, show a mic-level meter, warn "too noisy, move the phone closer" when the level is poor. Server side: if the transcript is empty or very short, ask the farmer to repeat instead of guessing.
6. **Report file the officer can use.** One-page PDF with the fields, the **escalation banner** (if flagged), the original transcript, and a QR/short ID. Also a **WhatsApp/SMS-ready text summary** (plain text) the farmer can share. The JSON is downloadable too.
7. **Offline-first queue (stretch).** If the network drops, store the audio in IndexedDB and send it when back online, with a clear "saved, will send when connected" message. Strong for the "low-end device in a field" story.
8. **Built-in evaluation harness.** A script that runs a set of **synthetic spoken test cases** (generated with Timbre TTS, then mixed with wind/traffic noise using ffmpeg/sox at several SNR levels) through the whole pipeline and prints **field accuracy** and **escalation recall/precision**. Put the results table in the project README. Judges score exactly these things, so showing numbers is a strong signal.

---

## Safety and guardrails in code

- System prompt for every Evon call must state: log and escalate only; **never** name pesticides, give doses, or recommend treatments; if asked, say the agriculture officer will advise.
- **Output filter** before TTS: a blocklist/regex pass for treatment-advice patterns (chemical names, "spray", "mg/ml", "dose", "per litre", etc.). If the reply trips the filter, replace it with the safe fallback line.
- Never claim certainty about the disease. Say what was **heard and logged**, not a diagnosis.
- Synthetic data only: make the UI show "Demo: synthetic farmer" and never ask for real personal details.

---

## Suggested project structure

```
farmers-voice/
  .env.example
  README.md                  # final project README for judges (see below)
  package.json
  server/
    index.ts                 # Express app, routes
    gnani/
      stt.ts                 # Prisma adapter
      llm.ts                 # Evon adapter (OpenAI-compatible chat)
      tts.ts                 # Timbre adapter
    pipeline/
      session.ts             # per-session state machine
      extract.ts             # transcript -> report fields
      normalize.ts           # numbers, units, dates
      readback.ts            # builds read-back text per language
      safety.ts              # output filter
    escalation/
      rules.json
      engine.ts
      cluster.ts             # outbreak cluster logic
    report/
      pdf.ts                 # PDF generation
      share.ts               # plain-text summary
  public/
    index.html               # farmer UI
    officer.html             # officer / cluster view
    app.js
  data/
    crop_stages.json
    unit_conversions.json
    seed_reports.json        # synthetic demo reports
  eval/
    cases.json               # synthetic utterances + expected fields/escalation
    run_eval.ts
    add_noise.sh
```

---

## Milestones (do in order; each ends with a demo-able state)

1. **M1: Round trip.** Hold button, record, send to Prisma, show transcript. Then send to Evon, print JSON extraction on screen. *(Prove the three Gnani calls work.)*
2. **M2: Voice reply.** Timbre speaks a follow-up question and the read-back. Basic state machine with missing-field follow-ups.
3. **M3: Corrections.** "Nahi, paanch acre" updates one field and re-confirms it.
4. **M4: Escalation.** Three-layer engine, interrupts the flow, flags the report. Test hard on recall.
5. **M5: Report file.** PDF + JSON + share text with the escalation banner. Test with Hindi text.
6. **M6: Noise + normalizer.** Mic gating, empty-transcript retry, unit and duration normalization.
7. **M7: Differentiators.** Cluster radar (`/officer`), confidence-aware read-back, growth-stage inference.
8. **M8: Evaluation + polish.** Eval harness with noise, results table, demo script, final README, `.env.example`, clean run instructions.

If time runs short, **cut from the bottom**, never from the top. A reliable M1-M5 beats a flaky M7.

---

## Demo plan (what the judges will do)

Judges speak crop problems live with outdoor noise playing, in any supported language with English code-mix. Rehearse at least these:

- Hindi + English mix: "gehun hai, do acre, teen hafte se patte peele ho rahe hain, poore khet mein" (expect: escalate).
- A correction mid-flow: "nahi, paanch acre".
- A non-urgent case (a few plants with spots) that should **not** escalate (shows precision, not just recall).
- A sudden wilting / pest swarm case (expect: escalate).
- A second language (e.g. Tamil, Telugu, Marathi, or Bengali) to show multilingual support.
- A question asking for medicine/spray (expect: safe refusal, "officer will advise").

---

## TODO for the developer (things the agent cannot do for you)

- [ ] Create the Gnani API key and put it in `.env` (`GNANI_API_KEY=`). Confirm the exact endpoint paths and payloads from the Quick Start.
- [ ] Pick a **public agri-extension guideline** (for example from ICAR, a state agriculture department/extension portal, or FAO) for the escalation signs and crop-stage table. **Cite it in the final README** with the link. Verify the content yourself; do not copy from memory.
- [ ] Find the correct local agriculture officer / helpline contact for the demo and put it in config (verify it is correct before showing it; use a clearly synthetic placeholder if unsure).
- [ ] Check the hackathon Schedule tab for the **submission deadline** and the Devfolio submission requirements (repo link, demo video, etc.).

---

## Final deliverables

- Working app that runs with `npm install` then `npm start` (document any extra steps).
- `.env.example` and a README that includes: what it does, architecture diagram (simple), how to run, the **cited guideline**, the **escalation list**, the **evaluation results table**, and the guardrails (no treatment advice, synthetic data only).
- Public GitHub repo (no secrets committed) and a short demo video if required.
