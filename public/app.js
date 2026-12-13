import { VoiceOrb } from "./js/orb.js";
import { mountAssistant } from "./js/assistant.js";

let sessionId = null;
let mediaRecorder = null;
let chunks = [];
let stream = null;
let audioContext = null;
let analyser = null;
let meterFrame = null;
let lastReport = null;
let detectedLanguage = "hi-IN";
let correctionField = null;
let shareText = "";
let shortTranscriptCount = 0;
let recordingStartPromise = null;
let stopAfterMicPermission = false;
let pointerPressedAt = 0;
let pointerStartedRecording = false;
let playbackAudio = null;
let spaceStarted = false;

const micOrb = new VoiceOrb(document.querySelector("#micOrb"));
const conversation = document.querySelector("#conversation");
const textInput = document.querySelector("#textInput");

async function startSession() {
  const response = await fetch("/api/session/start", { method:"POST" });
  const data = await response.json();
  sessionId = data.sessionId;
  lastReport = data.report;
  renderReport(data.report);
}

function toast(message) {
  const node = document.querySelector("#toast");
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("show"), 2600);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[char]));
}

function addBubble(side, text, state) {
  const bubble = document.createElement("div");
  bubble.className = `bubble ${side}`;
  const words = String(text).split(/\s+/).filter(Boolean).map((word, index) =>
    `<span style="display:inline-block;animation:bubble-in 220ms ease-out ${Math.min(index * 35, 700)}ms both">${escapeHtml(word)}&nbsp;</span>`
  ).join("");
  bubble.innerHTML = `<span class="bubble-meta">${side === "farmer" ? "You" : "Agent"} · ${escapeHtml(state)}</span>${words}`;
  conversation.append(bubble);
  conversation.scrollTop = conversation.scrollHeight;
  if (conversation.children.length > 8) conversation.firstElementChild.remove();
}

function languageName(code) {
  return { "hi-IN":"Hindi", "bn-IN":"Bangla", "en-IN":"English", "gu-IN":"Gujarati", "kn-IN":"Kannada", "ml-IN":"Malayalam", "mr-IN":"Marathi", "pa-IN":"Punjabi", "ta-IN":"Tamil", "te-IN":"Telugu" }[code] || "Auto";
}

function renderReport(report) {
  const fields = [
    ["crop","Crop",report.crop],
    ["sowing_date","Sowing date",report.sowing_date_text || report.sowing_date],
    ["growth_stage","Growth stage",report.growth_stage],
    ["symptom","Symptoms",report.symptom],
    ["area_affected","Affected area",report.area_affected?.raw || (report.area_affected?.value != null ? `${report.area_affected.value} acre` : null)],
    ["since_when","Since when",report.since_when?.raw || (report.since_when?.days != null ? `${report.since_when.days} days` : null)]
  ];
  const grid = document.querySelector("#fieldGrid");
  grid.innerHTML = fields.map(([key,label,value]) => {
    const lowConfidence = report.field_confidence?.[key] != null && report.field_confidence[key] < 0.7;
    const numberField = key === "area_affected" || key === "since_when";
    const confirm = lowConfidence || (numberField && value);
    return `<button class="field-card ${value ? "filled" : ""} ${confirm ? "confirm" : ""}" type="button" data-field="${key}" aria-label="${escapeHtml(label)}: ${value ? escapeHtml(value) : "not provided"}">
      <label>${escapeHtml(label)}</label>
      <span class="field-value">${value ? escapeHtml(value) : "Not provided yet"}</span>
      <span class="field-state">${value ? (confirm ? "Amber · Please confirm" : "✓ Confirmed") : "○ Voice prompt needed"}</span>
    </button>`;
  }).join("");

  const count = fields.filter(([, , value]) => value).length;
  document.querySelector("#progressText").textContent = `${count} of 6 details collected`;
  document.querySelector("#progressFill").style.width = `${count / 6 * 100}%`;
  document.querySelector("#reportStatus").textContent = report.escalate ? "Escalate" : `${count}/6 complete`;
  document.querySelector("#escalation").classList.toggle("show", Boolean(report.escalate));

  grid.querySelectorAll(".field-card").forEach((card) => {
    card.addEventListener("click", () => {
      correctionField = card.dataset.field;
      textInput.value = "";
      textInput.placeholder = `Type a correction for ${card.querySelector("label").textContent}…`;
      textInput.focus();
      addBubble("agent", `You can correct ${card.querySelector("label").textContent} by voice or typing.`, "Correction");
      toast(`Correction mode: ${card.querySelector("label").textContent}`);
    });
  });
}

async function prepareMic() {
  if (stream) return;
  stream = await navigator.mediaDevices.getUserMedia({
    audio:{ channelCount:1, echoCancellation:true, noiseSuppression:true, autoGainControl:true }
  });
  audioContext = new AudioContext();
  const source = audioContext.createMediaStreamSource(stream);
  const filter = audioContext.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = 80;
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;
  source.connect(filter);
  filter.connect(analyser);
  monitorLevel();
}

function monitorLevel() {
  const values = new Uint8Array(analyser.frequencyBinCount);
  const tick = () => {
    analyser.getByteFrequencyData(values);
    const rms = values.reduce((sum, value) => sum + value * value, 0) / values.length;
    const level = Math.min(100, Math.sqrt(rms) * 1.8);
    document.querySelector("#meterFill").style.width = `${level}%`;
    micOrb.setLevel(level);
    const noisy = level < 8;
    document.querySelector("#noiseWarning").textContent = noisy ? "I may not hear clearly. Move closer or reduce outdoor noise." : "";
    meterFrame = requestAnimationFrame(tick);
  };
  tick();
}

async function beginRecording() {
  if (recordingStartPromise || mediaRecorder?.state === "recording") return recordingStartPromise;
  stopAfterMicPermission = false;
  recordingStartPromise = (async () => {
  try {
    await prepareMic();
    if (stopAfterMicPermission) return;
    chunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType:MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : undefined });
    mediaRecorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    mediaRecorder.onstop = sendRecording;
    mediaRecorder.start();
    micOrb.setState("listening");
    addBubble("agent", "Listening to your field description…", "Listening");
    if (navigator.vibrate) navigator.vibrate(18);
  } catch {
    micOrb.setState("error");
    document.querySelector("#noiseWarning").textContent = "I couldn't hear you. Move the phone closer and try again.";
  }
  })();
  try {
    await recordingStartPromise;
  } finally {
    recordingStartPromise = null;
    if (stopAfterMicPermission) {
      stopAfterMicPermission = false;
      if (mediaRecorder?.state === "recording") endRecording();
    }
  }
}

function endRecording() {
  if (mediaRecorder?.state === "recording") {
    mediaRecorder.stop();
    micOrb.setState("thinking");
  } else if (recordingStartPromise) {
    stopAfterMicPermission = true;
  }
}

async function sendRecording() {
  const blob = new Blob(chunks, { type:mediaRecorder?.mimeType || "audio/webm" });
  if (blob.size < 100) {
    shortTranscriptCount++;
    micOrb.setState("error");
    toast("I couldn't hear you. Move the phone closer and try again.");
    return;
  }
  const form = new FormData();
  form.append("sessionId", sessionId);
  form.append("audio", blob, "clip.webm");
  await processRequest(fetch("/api/process", { method:"POST", body:form }));
}

async function processRequest(promise) {
  try {
    const response = await promise;
    const data = await response.json();
    if (!response.ok) throw new Error("Unable to process this turn");
    updateFromResponse(data);
  } catch {
    micOrb.setState("error");
    toast("The connection is slow. Please try once more.");
  }
}

function updateFromResponse(data) {
  const transcript = data.transcript || "";
  if (transcript) {
    addBubble("farmer", transcript, "Heard");
  } else {
    shortTranscriptCount++;
  }
  detectedLanguage = data.languageCode || detectedLanguage;
  document.querySelector("#languageBadge").textContent = `Voice: ${languageName(detectedLanguage)}`;
  lastReport = data.report;
  renderReport(data.report);
  addBubble("agent", data.reply, data.state === "ESCALATE_MESSAGE" ? "Escalation" : data.state);
  document.querySelector("#welcome").style.display = "none";
  speak(data.reply, detectedLanguage);
}

async function speak(text, languageCode) {
  if (!text) return;
  micOrb.setState("speaking");
  try {
    const response = await fetch("/api/tts", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ text, languageCode })
    });
    if (!response.ok) throw new Error();
    const blob = await response.blob();
    playbackAudio = new Audio(URL.createObjectURL(blob));
    playbackAudio.onended = () => {
      playbackAudio = null;
      micOrb.setState("idle");
    };
    await playbackAudio.play();
  } catch {
    micOrb.setState("idle");
    toast("Voice reply is unavailable. The text is shown above.");
  }
}

async function sendText() {
  const transcript = textInput.value.trim();
  if (!transcript) return;
  micOrb.setState("thinking");
  const languageCode = detectedLanguage;
  await processRequest(fetch("/api/process-text", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ sessionId, transcript, languageCode, correctionField })
  }));
  correctionField = null;
  textInput.value = "";
  textInput.placeholder = "Type instead…";
  document.querySelector("#welcome").style.display = "none";
}

const orbButton = document.querySelector("#micOrb");
orbButton.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  pointerPressedAt = performance.now();
  pointerStartedRecording = false;
  orbButton.setPointerCapture(event.pointerId);
  if (micOrb.button.classList.contains("speaking")) {
    playbackAudio?.pause();
    playbackAudio = null;
    micOrb.setState("idle");
  } else if (mediaRecorder?.state === "recording" || recordingStartPromise) {
    endRecording();
  } else {
    pointerStartedRecording = true;
    beginRecording();
  }
});
orbButton.addEventListener("pointerup", () => {
  // A short tap toggles recording; a press-and-hold still stops on release.
  if (pointerStartedRecording && performance.now() - pointerPressedAt >= 350) endRecording();
  pointerStartedRecording = false;
});
orbButton.addEventListener("pointercancel", () => {
  if (pointerStartedRecording) endRecording();
  pointerStartedRecording = false;
});
orbButton.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("keydown", (event) => {
  if (event.code === "Space" && (event.target === document.body || event.target === orbButton) && !event.repeat) {
    event.preventDefault();
    if (mediaRecorder?.state === "recording" || recordingStartPromise) {
      endRecording();
      spaceStarted = false;
    } else {
      spaceStarted = true;
      beginRecording();
    }
  }
});
window.addEventListener("keyup", (event) => {
  if (event.code === "Space" && (event.target === document.body || event.target === orbButton) && spaceStarted) {
    endRecording();
    spaceStarted = false;
  }
});

document.querySelector("#sendText").addEventListener("click", sendText);
textInput.addEventListener("keydown", (event) => { if (event.key === "Enter") sendText(); });

document.querySelectorAll(".example").forEach((button) => {
  button.addEventListener("click", () => {
    textInput.value = button.dataset.text;
    sendText();
  });
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => {
    textInput.value = button.dataset.prompt;
    textInput.focus();
  });
});

document.querySelector("#themeButton").addEventListener("click", () => {
  const dark = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  localStorage.setItem("fv-theme", dark ? "dark" : "light");
});
const savedTheme = localStorage.getItem("fv-theme");
if (savedTheme) document.documentElement.dataset.theme = savedTheme;

document.querySelector("#settingsButton").addEventListener("click", () => toast("Text size and sound controls are ready for the next demo pass."));

document.querySelector("#languageChip").addEventListener("click", () => toast("Tap text fields, or choose language through the assistant."));

document.querySelector("#contactOfficerButton").addEventListener("click", () => {
  toast("Synthetic placeholder: verify the local agriculture officer number before public use.");
});

document.querySelector("#newReportButton").addEventListener("click", () => location.reload());

document.querySelector("#shareButton").addEventListener("click", async () => {
  if (!shareText) return;
  if (navigator.share) await navigator.share({ title:"Farmer's Voice report", text:shareText });
  else {
    await navigator.clipboard.writeText(shareText);
    toast("Report summary copied");
  }
});

document.querySelector("#confirmButton").addEventListener("click", async () => {
  const response = await fetch("/api/reports/finalize", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ sessionId })
  });
  const data = await response.json();
  if (!response.ok) { toast("The report is not ready to finalize."); return; }
  shareText = data.shareText;
  document.querySelector("#downloads").classList.add("show");
  document.querySelector("#pdfLink").href = `/api/reports/${encodeURIComponent(data.report.report_id)}/pdf`;
  document.querySelector("#jsonLink").href = `/api/reports/${encodeURIComponent(data.report.report_id)}/json`;
  toast("Report finalized");
});

document.querySelector("#listenReport").addEventListener("click", async () => {
  const response = await fetch("/api/report-readback", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ sessionId, languageCode:detectedLanguage })
  });
  const data = await response.json();
  if (!response.ok) { toast("The report is not ready yet."); return; }
  addBubble("agent", data.text, "Full report");
  speak(data.text, data.languageCode);
});

startSession();
// Let the assistant sparkle button be moved anywhere on screen without blocking form controls.
function setupDraggableAssistant() {
  const button = document.querySelector("#assistantFloat");
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;

  function restorePosition() {
    try {
      const saved = JSON.parse(localStorage.getItem("fv-assistant-position"));
      if (!saved) return;
      const size = button.getBoundingClientRect().width;
      const left = Math.max(8, Math.min(window.innerWidth - size - 8, saved.left));
      const top = Math.max(8, Math.min(window.innerHeight - size - 8, saved.top));
      button.style.left = `${left}px`;
      button.style.top = `${top}px`;
      button.style.right = "auto";
      button.style.bottom = "auto";
    } catch {
      localStorage.removeItem("fv-assistant-position");
    }
  }

  restorePosition();
  window.addEventListener("resize", restorePosition);

  button.addEventListener("pointerdown", (event) => {
    dragging = true;
    moved = false;
    button.dataset.dragging = "false";
    startX = event.clientX - button.getBoundingClientRect().left;
    startY = event.clientY - button.getBoundingClientRect().top;
    button.setPointerCapture(event.pointerId);
    button.classList.add("dragging");
  });

  button.addEventListener("pointermove", (event) => {
    if (!dragging) return;
    const rect = button.getBoundingClientRect();
    const size = rect.width;
    const left = Math.max(8, Math.min(window.innerWidth - size - 8, event.clientX - startX));
    const top = Math.max(8, Math.min(window.innerHeight - size - 8, event.clientY - startY));
    button.style.left = `${left}px`;
    button.style.top = `${top}px`;
    button.style.right = "auto";
    button.style.bottom = "auto";
    moved = true;
    button.dataset.dragging = "true";
  });

  function stopDragging(event) {
    if (!dragging) return;
    dragging = false;
    button.classList.remove("dragging");
    if (event.pointerId != null && button.hasPointerCapture(event.pointerId)) {
      button.releasePointerCapture(event.pointerId);
    }
    const rect = button.getBoundingClientRect();
    localStorage.setItem("fv-assistant-position", JSON.stringify({ left: rect.left, top: rect.top }));
  }

  button.addEventListener("pointerup", stopDragging);
  button.addEventListener("pointercancel", stopDragging);
  button.addEventListener("click", (event) => {
    if (moved) {
      event.preventDefault();
      event.stopPropagation();
      moved = false;
      setTimeout(() => {
        button.dataset.dragging = "false";
      }, 0);
    }
  });
}

setupDraggableAssistant();
mountAssistant({
  getSessionId: () => sessionId,
  getLanguage: () => detectedLanguage
});
