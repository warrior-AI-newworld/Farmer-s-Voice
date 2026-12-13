export class VoiceOrb {
  constructor(button) {
    this.button = button;
    this.ripples = [...document.querySelectorAll(".mic-ripple")];
    this.setState("idle");
  }

  setState(state) {
    this.button.className = `mic-orb ${state === "idle" ? "" : state}`;
    this.button.setAttribute("aria-pressed", String(state === "listening"));
    const label = this.button.querySelector(".mic-label");
    const hint = this.button.querySelector(".mic-hint");
    const labels = {
      idle: ["Tap to talk", "tap again to stop"],
      listening: ["Listening", "tap again to stop"],
      thinking: ["Understanding", "please wait"],
      speaking: ["Speaking", "tap to interrupt"],
      error: ["Try again", "move closer"]
    };
    const copy = labels[state] || labels.idle;
    label.textContent = copy[0];
    hint.textContent = copy[1];
  }

  setLevel(level) {
    const clamped = Math.max(0, Math.min(100, level));
    this.ripples.forEach((ripple, index) => {
      ripple.style.opacity = String(Math.min(.7, clamped / 100));
      ripple.style.transform = `scale(${.78 + (clamped / 100) * (.34 + index * .08)})`;
    });
  }
}
