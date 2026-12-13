export function mountAssistant(options) {
  const mount = document.querySelector("#assistantMount");
  const panel = document.createElement("section");
  panel.className = "assistant-panel";
  panel.innerHTML = `
    <div class="assistant-head"><span aria-hidden="true">✦</span><strong>Farmer Assistant</strong><button class="assistant-close" type="button" aria-label="Close">×</button></div>
    <div class="assistant-messages" aria-live="polite">
      <div class="assistant-message bot">I can help explain missing fields or how to correct the report. I cannot provide pesticide or treatment advice.</div>
    </div>
    <div class="assistant-chips">
      <button class="chip" data-message="What should I say next?">What should I say?</button>
      <button class="chip" data-message="Explain my report in simple words.">Explain report</button>
      <button class="chip" data-message="How do I correct one field?">Correct a field</button>
      <button class="chip" data-message="What does escalation mean?">Escalation</button>
    </div>
    <form class="assistant-form"><input aria-label="Ask the assistant" placeholder="Ask about the report"><button type="submit" aria-label="Send">↑</button></form>
  `;
  mount.replaceChildren(panel);

  const close = panel.querySelector(".assistant-close");
  const messages = panel.querySelector(".assistant-messages");
  const input = panel.querySelector("input");
  const history = [];

  close.addEventListener("click", () => {
    panel.classList.remove("open");
    document.querySelector("#assistantSide")?.classList.remove("assistant-active");
  });

  const floatButton = document.querySelector("#assistantFloat");
  floatButton.setAttribute("aria-expanded", "false");
  floatButton.addEventListener("click", (event) => {
    if (floatButton.dataset.dragging === "true") return;
    const side = document.querySelector("#assistantSide");
    const isOpen = panel.classList.contains("open");
    if (isOpen) {
      panel.classList.remove("open");
      side?.classList.remove("assistant-active");
      floatButton.setAttribute("aria-expanded", "false");
      return;
    }
    panel.classList.add("open");
    side?.classList.add("assistant-active");
    floatButton.setAttribute("aria-expanded", "true");
    if (window.innerWidth > 860) {
      panel.scrollIntoView({ behavior:"smooth", block:"nearest" });
      panel.animate(
        [{ boxShadow:"0 0 0 0 rgba(228,173,67,0)" }, { boxShadow:"0 0 0 5px rgba(228,173,67,.28)" }, { boxShadow:"0 10px 30px rgba(69,76,55,.10)" }],
        { duration:700 }
      );
    }
  });

  async function send(text) {
    if (!text.trim()) return;
    history.push({ role:"user", text });
    messages.insertAdjacentHTML("beforeend", `<div class="assistant-message user">${escapeHtml(text)}</div>`);
    input.value = "";
    const thinking = document.createElement("div");
    thinking.className = "assistant-message bot";
    thinking.textContent = "Thinking…";
    messages.append(thinking);
    messages.scrollTop = messages.scrollHeight;
    try {
      const response = await fetch("/api/assistant", {
        method:"POST",
        headers:{ "Content-Type":"application/json" },
        body: JSON.stringify({
          sessionId: options.getSessionId(),
          languageCode: options.getLanguage(),
          message:text,
          history
        })
      });
      const data = await response.json();
      thinking.remove();
      const reply = String(data.reply || "Ask the main voice agent for the missing field.");
      history.push({ role:"assistant", text:reply });
      messages.insertAdjacentHTML("beforeend", `<div class="assistant-message bot">${escapeHtml(reply)}</div>`);
    } catch {
      thinking.textContent = "The assistant is unavailable right now.";
    }
    messages.scrollTop = messages.scrollHeight;
  }

  panel.querySelector(".assistant-form").addEventListener("submit", (event) => {
    event.preventDefault();
    send(input.value);
  });
  panel.querySelectorAll("[data-message]").forEach((button) => {
    button.addEventListener("click", () => send(button.dataset.message));
  });

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[char]));
  }

  return {
    open: () => panel.classList.add("open"),
    close: () => panel.classList.remove("open"),
    panel
  };
}
