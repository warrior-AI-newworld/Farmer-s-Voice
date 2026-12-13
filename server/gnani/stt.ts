const BASE_URL = "https://api.vachana.ai";

export async function transcribeAudio(audio: Buffer, filename: string, mimeType: string) {
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");

  const form = new FormData();
  form.append("audio_file", new Blob([new Uint8Array(audio)], { type: mimeType }), filename);
  form.append("model", "prisma-v3.0");
  form.append("language_code", "indic-auto");
  form.append("format", "codemix");

  const response = await fetch(`${BASE_URL}/stt/v3`, {
    method: "POST",
    headers: { "X-API-Key-ID": key },
    body: form
  });

  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message || `STT failed: ${response.status}`);
  return {
    transcript: String(body.transcript || "").trim(),
    languageCode: String(body.detected_language_code || "hi-IN")
  };
}
