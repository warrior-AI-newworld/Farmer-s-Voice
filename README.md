# Farmer's Voice

Farmer's Voice is a mobile-first crop field report agent built for HackOdisha 6.0. A farmer taps the microphone to start and stop recording, speaks in a supported Indian language or English code-mix, and receives a structured report, an officer escalation when appropriate, and PDF/JSON/share outputs.

## Architecture

```text
Phone browser -> Express /api/process -> Gnani Prisma STT
                                      -> Evon extraction/classifier
                                      -> local escalation engine
                                      -> Gnani Timbre TTS
```

The UI is plain HTML/JavaScript. The server uses TypeScript and Express, keeps active sessions in memory, and reloads finalized reports from `data/reports.json` after restart.

## Run

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Create a key at `https://app.gnani.ai/voice` and set `GNANI_API_KEY`.
5. Run `npm start`.
6. Open `http://localhost:3000`.
7. Open `http://localhost:3000/officer` for the synthetic cluster view.

Text entry works without a microphone. Live extraction, escalation classification, speech recognition, and voice replies require a valid Gnani key. Voice recordings are converted to mono 16 kHz WAV and automatically stop after 25 seconds. Choose a language from the selector or use automatic Hindi/English detection.

The server binds to loopback by default. For a public deployment, set `NODE_ENV=production`, bind behind HTTPS, and configure a random `APP_ACCESS_CODE` of at least 16 characters. The browser uses a short-lived HttpOnly session cookie; API routes are also rate-limited per client IP.

## Gnani APIs

Calls are in thin adapters under `server/gnani/`:

- Prisma v3.0: `POST https://api.vachana.ai/stt/v3`
- Evon v3.5: `POST https://api.vachana.ai/v1/chat/completions`
- Timbre v3.0: `POST https://api.vachana.ai/api/v1/tts/inference`

The API key is read from `.env` and sent only by the server. Do not commit `.env`.

## Escalation

Escalation uses deterministic multilingual symptom-plus-scope rules, an Evon classification call, and an uncertainty rule. Evon failures are logged and fail safe to escalation. The report is evaluated using its full accumulated transcript, and once escalated it stays escalated across later turns.

Starting signs:

- Whole-plot or whole-field widespread yellowing
- Sudden wilting, especially overnight
- Large pest/insect swarm

Guideline source (verify before public demonstration): Government of India Plant Protection &amp; Quarantine Directorate, Integrated Pest Management:

- `https://ppqs.gov.in/divisions/integrated-pest-management`

The listed signs are conservative intake triggers, not diagnoses. The exact extension-office escalation procedure and local contact must be verified by the hackathon team before a real deployment.

## Safety

- Every Evon prompt prohibits pesticide names, doses, and treatment advice.
- Server-side text filtering replaces treatment patterns with a safe referral to the agriculture officer.
- The UI labels all example farmers as synthetic.
- The app does not request or store real names, phone numbers, or locations.
- Reports never claim a disease diagnosis.

## Report and officer features

- PDF with escalation banner, field values, original transcript, and report ID
- JSON download and phone share summary
- 7-day outbreak cluster grouping by village and symptom category
- Synthetic seed reports show a cluster alert on the officer page
- Area/duration normalization with original phrases preserved
- Mic level meter and repeat prompt for empty transcripts
- Field-specific voice or text corrections
- Per-field confirmation for numeric and inferred values
- Bundled SIL Open Font License Noto Sans Devanagari for Hindi PDFs
- Officer contact action is enabled only with a configured, verified `PUBLIC_OFFICER_PHONE`

## Evaluation

Run `npm run eval` for deterministic multilingual escalation, native-script number extraction, and sticky-escalation regression checks:

The command reports area and duration accuracy alongside escalation precision and recall. It exits unsuccessfully if any regression case fails. Run `npm run eval:audio` to verify 16 kHz mono PCM WAV encoding and stereo downmixing.

The full audio/noise harness is a stretch milestone and should be run with actual Timbre-generated test clips and a generated noise mix before the final judges' rehearsal.

## Demo examples

- `gehun hai, do acre, teen hafte se patte peele hain, poore khet mein`
- `achanak poore khet mein paudhe murjhha gae hain`
- `hazaron keet poore khet mein hain`
- `nahi, paanch acre`
- `kapas mein kuch plant par spots hain`
