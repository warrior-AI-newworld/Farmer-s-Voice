const BASE_URL = "https://api.vachana.ai";
let sttQueue: Promise<void> = Promise.resolve();

async function sendTranscription(audio: Buffer, filename: string, mimeType: string, languageCode: string) {
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");

  const form = new FormData();
  form.append("audio_file", new Blob([new Uint8Array(audio)], { type: mimeType }), filename);
  form.append("model", "prisma-v3.0");
  form.append("language_code", languageCode);
  form.append("format", "codemix");

  const response = await fetch(`${BASE_URL}/stt/v3`, {
    method: "POST",
    headers: { "X-API-Key-ID": key },
    body: form
  });

  const body = await response.json();
  if (!response.ok) {
    const error = new Error(body?.error?.message || `STT failed: ${response.status}`) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return {
    transcript: String(body.transcript || "").trim(),
    languageCode: String(body.detected_language_code || "hi-IN")
  };
}

export function transcribeAudio(audio: Buffer, filename: string, mimeType: string, languageCode?: string) {
  const selected = languageCode && languageCode !== "auto"
    ? languageCode
    : process.env.GNANI_STT_LANGUAGES || "hi-IN,en-IN";
  const task = sttQueue.then(() => sendTranscription(audio, filename, mimeType, selected));
  sttQueue = task.then(() => undefined, () => undefined);
  return task;
}
