const BASE_URL = "https://api.vachana.ai";
const SYSTEM_SAFETY = `You help an agricultural officer intake crop reports.
Only log the symptoms and facts heard. Never name pesticides or medicines, never give doses or treatment advice, and never diagnose a disease.
If asked for treatment, say that the local agriculture officer will advise.`;

async function chat(messages: Array<{ role: string; content: string }>, temperature = 0) {
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");

  const response = await fetch(`${BASE_URL}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key-ID": key
    },
    body: JSON.stringify({
      model: "evon-v3.5",
      messages,
      temperature,
      reasoning_effort: "none",
      max_tokens: 800,
      response_format: { type: "json_object" }
    })
  });

  if (!response.ok) throw new Error(`Evon failed: ${response.status} ${await response.text()}`);
  const body = await response.json();
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new Error("Evon returned no JSON content");
  return JSON.parse(String(content).replace(/^```json\s*/i, "").replace(/```$/i, "").trim());
}

export async function extractReport(transcript: string, current: any, correctionField?: string) {
  return chat([
    { role: "system", content: `${SYSTEM_SAFETY}
Return valid JSON only. Update only fields mentioned in the transcript. ${correctionField ? `This is a correction to "${correctionField}"; update only that field and leave every other field null.` : ""}
Return JSON matching this shape:
{"farmer":{"name":null,"village":null,"district":null},"crop":null,"sowing_date":null,"sowing_date_text":null,"growth_stage":null,"symptom":null,"symptom_category":null,"area_affected":{"value":null,"unit":null,"raw":null},"since_when":{"days":null,"raw":null},"language":"hi","field_confidence":{}}
Use null for fields not mentioned. Convert area and durations only when clearly spoken; preserve the raw phrase.` },
    { role: "user", content: `Current partial report:\n${JSON.stringify(current)}\n\n${correctionField ? `Only correct ${correctionField} from this utterance. ` : ""}Transcript:\n${transcript}` }
  ]);
}

export async function classifyEscalation(transcript: string) {
  return chat([
    { role: "system", content: `${SYSTEM_SAFETY}
Classify whether the report needs immediate contact with a local agriculture officer.
Escalate only when a crop symptom and a scope/severity indicator are both present: widespread whole-field yellowing, sudden/widespread wilting, or a large pest/locust swarm.
Rain, flooding, or an overnight weather event without crop symptoms is not an outbreak sign.
Be conservative toward escalation. Return {"escalate":boolean,"category":string|null,"reason":string|null}.` },
    { role: "user", content: transcript }
  ]);
}

export async function assistantChat(message: string, report: any, languageCode: string, history: any[]) {
  const historyMessages = (history || []).slice(-8).map((item: any) => ({
    role: item.role === "user" ? "user" : "assistant",
    content: String(item.text || "")
  }));
  const key = process.env.GNANI_API_KEY;
  if (!key) throw new Error("GNANI_API_KEY is not set");
  const response = await fetch(`${BASE_URL}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key-ID": key
    },
    body: JSON.stringify({
      model: "evon-v3.5",
      messages: [
        { role: "system", content: `${SYSTEM_SAFETY}
You are Farmer's Voice Assistant. Give only short information about the report, missing fields, how to describe a symptom, how to correct a field, and what an officer escalation means.
Never name pesticides or medicines, give doses, or recommend treatment.
If asked for treatment, say in the user's language that the agriculture officer will advise.
Keep every reply to 1-3 short sentences in the user's language.
Current language code: ${languageCode}
Current report state: ${JSON.stringify(report)}` },
        ...historyMessages,
        { role: "user", content: message }
      ],
      temperature: 0.2,
      reasoning_effort: "none",
      max_tokens: 300,
      response_format: { type: "text" }
    })
  });
  if (!response.ok) throw new Error(`Evon assistant failed: ${response.status}`);
  const body = await response.json();
  const content = body?.choices?.[0]?.message?.content;
  if (!content) throw new Error("Evon assistant returned no reply");
  return { reply: String(content).trim() };
}
