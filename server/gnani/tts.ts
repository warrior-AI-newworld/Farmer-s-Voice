const BASE_URL = "https://api.vachana.ai";

export async function synthesize(text: string, languageCode = "hi-IN") {
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");

  const response = await fetch(`${BASE_URL}/api/v1/tts/inference`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key-ID": key
    },
    body: JSON.stringify({
      text,
      voice: "Shivani",
      model: "timbre-v3.0",
      language: languageCode,
      speed: 0.9,
      audio_config: { sample_rate: 48000, encoding: "linear_pcm", container: "wav" }
    })
  });

  if (!response.ok) throw new Error(`Timbre failed: ${response.status} ${await response.text()}`);
  return Buffer.from(await response.arrayBuffer());
}
