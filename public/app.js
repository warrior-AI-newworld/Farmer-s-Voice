import { VoiceOrb } from "./js/orb.js";
import { mountAssistant } from "./js/assistant.js";
import { toPcmWav16k } from "./js/audio.js";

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
let recordingTimer = null;
let recordingActive = false;
let requestInFlight = false;
let config = { officerPhone: null, officerPhoneNeedsVerification: true };

const micOrb = new VoiceOrb(document.querySelector("#micOrb"));
const conversation = document.querySelector("#conversation");
const textInput = document.querySelector("#textInput");
const languageSelector = document.querySelector("#languageSelector");

function setSessionControls(enabled) {
  for (const selector of ["#micOrb", "#textInput", "#sendText", "#listenReport", "#confirmButton", "#assistantFloat"]) {
    const control = document.querySelector(selector);
    if (control) control.disabled = !enabled;
  }
}

async function startSession() {
  sessionId = null;
  setSessionControls(false);
  try {
    const configResponse = await fetch("/api/config");
    if (!configResponse.ok) throw new Error();
    config = await configResponse.json();
    const accessGate = document.querySelector("#accessGate");
    if (config.accessCodeRequired && !config.authenticated) {
      accessGate.hidden = false;
      document.querySelector("#sessionError").hidden = true;
      return;
    }

    accessGate.hidden = true;
    const sessionResponse = await fetch("/api/session/start", { method:"POST" });
    if (sessionResponse.status === 401) {
      accessGate.hidden = false;
      return;
    }
    if (!sessionResponse.ok) throw new Error();
    const data = await sessionResponse.json();
    if (!data.sessionId || !data.report) throw new Error();
    sessionId = data.sessionId;
    lastReport = data.report;
    renderReport(data.report);
    document.querySelector("#sessionError").hidden = true;
    setSessionControls(true);
  } catch {
    document.querySelector("#sessionError").hidden = false;
    toast("Could not connect to the report service. Retry when it is available.");
  }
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
    const confirmed = report.field_confirmations?.[key] === true;
    const confirm = Boolean(value && !confirmed && (lowConfidence || numberField || report.growth_stage_inferred && key === "growth_stage"));
    return `<button class="field-card ${value ? "filled" : ""} ${confirm ? "confirm" : ""}" type="button" data-field="${key}" aria-label="${escapeHtml(label)}: ${value ? escapeHtml(value) : "not provided"}">
      <label>${escapeHtml(label)}</label>
      <span class="field-value">${value ? escapeHtml(value) : "Not provided yet"}</span>
      <span class="field-state">${value ? (confirm ? "Amber · Please confirm" : "✓ Confirmed") : "○ Voice prompt needed"}</span>
      ${confirm ? `<span class="confirm-action" data-confirm-field="${key}">✓ Confirm this value</span>` : ""}
    </button>`;
  }).join("");

  const count = fields.filter(([, , value]) => value).length;
  document.querySelector("#progressText").textContent = `${count} of 6 details collected`;
  document.querySelector("#progressFill").style.width = `${count / 6 * 100}%`;
  document.querySelector("#reportStatus").textContent = report.escalate ? "Escalate" : `${count}/6 complete`;
  document.querySelector("#escalation").classList.toggle("show", Boolean(report.escalate));

  grid.querySelectorAll(".field-card").forEach((card) => {
    card.addEventListener("click", async (event) => {
      const confirmField = event.target.closest("[data-confirm-field]");
      if (confirmField) {
        event.stopPropagation();
        try {
          const response = await fetch("/api/confirm-field", {
            method:"POST",
            headers:{ "Content-Type":"application/json" },
            body:JSON.stringify({ sessionId, field:confirmField.dataset.confirmField })
          });
          const data = await response.json();
          if (!response.ok) throw new Error();
          lastReport = data.report;
          renderReport(data.report);
          toast("Field confirmed");
        } catch {
          toast("Could not confirm that field. Please try again.");
        }
        return;
      }
      correctionField = card.dataset.field;
      textInput.value = "";
      textInput.placeholder = `Type a correction for ${card.querySelector("label").textContent}…`;
      textInput.focus();
      addBubble("agent", `You can correct ${card.querySelector("label").textContent} by voice or typing.`, "Correction");
      toast(`Correction mode: ${card.querySelector("label").textContent}`);
    });
  });
  renderSuggestions(report);
}

function renderSuggestions(report) {
  const missing = [];
  if (!report.area_affected) missing.push(["Area missing? Try saying: do acre or one bigha.", "do acre"]);
  if (!report.growth_stage && !report.sowing_age_days) missing.push(["Tell me when you sowed, for example: 40 din pehle.", "40 din pehle boya"]);
  if (!report.symptom) missing.push(["Describe leaf color, plant location, and how many plants are affected.", "patte peele hain poore khet mein"]);
  if (!report.since_when) missing.push(["Say how long, for example: teen hafte se.", "teen hafte se"]);
  const host = document.querySelector("#contextSuggestions");
  host.innerHTML = missing.map(([label, text]) => `<button class="chip" type="button" data-suggestion="${escapeHtml(text)}">${escapeHtml(label)}</button>`).join("");
  host.querySelectorAll("[data-suggestion]").forEach((button) => {
    button.addEventListener("click", () => {
      textInput.value = button.dataset.suggestion;
      textInput.focus();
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
}

function monitorLevel() {
  if (!recordingActive || !analyser || meterFrame !== null) return;
  const values = new Uint8Array(analyser.frequencyBinCount);
  const tick = () => {
    if (!recordingActive) {
      meterFrame = null;
      return;
    }
    analyser.getByteFrequencyData(values);
    const rms = values.reduce((sum, value) => sum + value * value, 0) / values.length;
    const level = Math.min(100, Math.sqrt(rms) * 1.8);
    document.querySelector("#meterFill").style.width = `${level}%`;
    micOrb.setLevel(level);
    document.querySelector("#noiseWarning").textContent = level < 8 ? "Audio signal is low. Move closer to the phone or speak louder." : "";
    meterFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopMonitoring() {
  recordingActive = false;
  if (meterFrame !== null) cancelAnimationFrame(meterFrame);
  meterFrame = null;
  document.querySelector("#meterFill").style.width = "0%";
  document.querySelector("#noiseWarning").textContent = "";
  micOrb.setLevel(0);
}

function recorderType() {
  const candidates = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

async function beginRecording() {
  if (!sessionId) {
    toast("A report session is not ready yet. Please retry the connection.");
    return;
  }
  if (requestInFlight) return;
  if (recordingStartPromise || mediaRecorder?.state === "recording") return recordingStartPromise;
  stopAfterMicPermission = false;
  recordingStartPromise = (async () => {
  try {
    await prepareMic();
    if (stopAfterMicPermission) return;
    chunks = [];
    const mimeType = recorderType();
    mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    mediaRecorder.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    mediaRecorder.onstop = sendRecording;
    mediaRecorder.start();
    recordingActive = true;
    monitorLevel();
    recordingTimer = window.setTimeout(endRecording, 25_000);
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
    if (recordingTimer !== null) window.clearTimeout(recordingTimer);
    recordingTimer = null;
    stopMonitoring();
    mediaRecorder.stop();
    micOrb.setState("thinking");
  } else if (recordingStartPromise) {
    stopAfterMicPermission = true;
  }
}

async function sendRecording() {
  stopMonitoring();
  const captured = new Blob(chunks, { type:mediaRecorder?.mimeType || "audio/mp4" });
  if (captured.size < 100) {
    shortTranscriptCount++;
    micOrb.setState("error");
    toast("I couldn't hear you. Move the phone closer and try again.");
    return;
  }
  try {
    const blob = await toPcmWav16k(captured, audioContext);
    const form = new FormData();
    form.append("sessionId", sessionId);
    form.append("languageCode", languageSelector.value);
    if (correctionField) form.append("correctionField", correctionField);
    form.append("audio", blob, "clip.wav");
    await processRequest(() => fetch("/api/process", { method:"POST", body:form }));
  } catch {
    micOrb.setState("error");
    toast("This browser couldn't convert the recording. Please type the report or try another browser.");
  }
}

async function processRequest(promise) {
  if (!sessionId) {
    toast("A report session is not ready yet. Please retry the connection.");
    return false;
  }
  if (requestInFlight) {
    toast("One report update is still processing. Please wait a moment.");
    return false;
  }
  requestInFlight = true;
  orbButton.disabled = true;
  try {
    const response = await promise();
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 429) throw new Error("rate limit");
      if (response.status >= 500) throw new Error("voice service");
      throw new Error("recording");
    }
    updateFromResponse(data);
    return true;
  } catch (error) {
    micOrb.setState("error");
    if (error.message.includes("rate limit")) toast("Speech recognition is busy. Please wait a few seconds and try again.");
    else if (error.message.includes("voice service")) toast("The voice service could not process this update. Try again or enter it as text.");
    else if (error instanceof TypeError) toast("Couldn't connect to the report service. Check your connection and try again.");
    else toast("This recording or report could not be processed. Please check it and try again.");
    return false;
  } finally {
    requestInFlight = false;
    orbButton.disabled = false;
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
  correctionField = null;
  textInput.placeholder = "Type instead…";
  if (languageSelector.value === "auto") document.querySelector("#languageBadge").textContent = `Voice: ${languageName(detectedLanguage)}`;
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
  if (!sessionId) {
    toast("A report session is not ready yet. Please retry the connection.");
    return;
  }
  const transcript = textInput.value.trim();
  if (!transcript) return;
  micOrb.setState("thinking");
  const languageCode = languageSelector.value === "auto" ? detectedLanguage : languageSelector.value;
  const processed = await processRequest(() => fetch("/api/process-text", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body:JSON.stringify({ sessionId, transcript, languageCode, correctionField })
  }));
  if (processed) {
    textInput.value = "";
    document.querySelector("#welcome").style.display = "none";
  }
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

const textSizes = [16, 18, 20];
let textSizeIndex = Math.max(0, textSizes.indexOf(Number(localStorage.getItem("fv-text-size"))));
document.documentElement.style.fontSize = `${textSizes[textSizeIndex]}px`;
document.querySelector("#settingsButton").addEventListener("click", () => {
  textSizeIndex = (textSizeIndex + 1) % textSizes.length;
  document.documentElement.style.fontSize = `${textSizes[textSizeIndex]}px`;
  localStorage.setItem("fv-text-size", String(textSizes[textSizeIndex]));
  toast(`Text size: ${textSizes[textSizeIndex]}px`);
});

languageSelector.addEventListener("change", () => {
  document.querySelector("#languageBadge").textContent = languageSelector.value === "auto"
    ? `Voice: ${languageName(detectedLanguage)}`
    : `Voice: ${languageName(languageSelector.value)}`;
});

document.querySelector("#contactOfficerButton").addEventListener("click", () => {
  const phone = String(config.officerPhone || "").replace(/[^\d+]/g, "");
  if (!phone || !/^\+?\d{7,15}$/.test(phone)) {
    toast("Officer contact details are not configured yet.");
    return;
  }
  location.href = `tel:${phone}`;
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
setSessionControls(false);

document.querySelector("#accessForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = event.currentTarget.querySelector("button[type=submit]");
  const accessError = document.querySelector("#accessError");
  submitButton.disabled = true;
  accessError.textContent = "";
  try {
    const response = await fetch("/api/auth/login", {
      method:"POST",
      headers:{ "Content-Type":"application/json" },
      body:JSON.stringify({ code:document.querySelector("#accessCodeInput").value })
    });
    const data = await response.json();
    if (!response.ok) {
      accessError.textContent = data.error || "Access was denied.";
      return;
    }
    document.querySelector("#accessCodeInput").value = "";
    document.querySelector("#accessGate").hidden = true;
    await startSession();
  } catch {
    accessError.textContent = "Could not reach the server. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});

document.querySelector("#retrySessionButton").addEventListener("click", startSession);
startSession();
