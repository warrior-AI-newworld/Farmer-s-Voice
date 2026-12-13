# Farmer's Voice

Farmer's Voice is a mobile-first crop field report agent built for HackOdisha 6.0. A farmer holds a button, speaks in a supported Indian language or English code-mix, and receives a structured report, an officer escalation when appropriate, and PDF/JSON/share outputs.

## Architecture

```text
Phone browser -> Express /api/process -> Gnani Prisma STT
                                      -> Evon extraction/classifier
                                      -> local escalation engine
                                      -> Gnani Timbre TTS
```

The UI is plain HTML/JavaScript. The server uses TypeScript and Express, keeps sessions in memory, and stores finalized demo reports in `data/reports.json`.

## Run

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env`.
4. Create a key at `https://app.gnani.ai/voice` and set `GNANI_API_KEY`.
5. Run `npm start`.
6. Open `http://localhost:3000`.
7. Open `http://localhost:3000/officer` for the synthetic cluster view.

The text-demo field can run the pipeline without a microphone. Audio use requires Gnani credentials.

## Gnani APIs

Calls are in thin adapters under `server/gnani/`:

- Prisma v3.0: `POST https://api.vachana.ai/stt/v3`
- Evon v3.5: `POST https://api.vachana.ai/v1/chat/completions`
- Timbre v3.0: `POST https://api.vachana.ai/api/v1/tts/inference`

The API key is read from `.env` and sent only by the server. Do not commit `.env`.

## Escalation

Escalation uses deterministic multilingual rules, an Evon classification call, and an uncertainty rule. The three outputs are combined with OR; every report update, including corrections, reruns the engine.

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
- Voice correction for area values

## Evaluation

Run `npm run eval` for a deterministic text-case smoke test:

| Case set | Field accuracy | Escalation precision | Escalation recall |
|---|---:|---:|---:|
| `eval/cases.json` | See generated console table | See generated console table | See generated console table |

The full audio/noise harness is a stretch milestone and should be run with actual Timbre-generated test clips and a generated noise mix before the final judges' rehearsal.

## Demo examples

- `gehun hai, do acre, teen hafte se patte peele hain, poore khet mein`
- `achanak poore khet mein paudhe murjhha gae hain`
- `hazaron keet poore khet mein hain`
- `nahi, paanch acre`
- `kapas mein kuch plant par spots hain`
