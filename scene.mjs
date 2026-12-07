import { mountBoard } from "./board-3d.mjs?v=3";

const bytes = new Intl.NumberFormat("en-US");
const description = "Client (Initiator), Server (Responder), and verifier store connected by a path showing protocol transfers.";

export function mountScene(host, onPacket) {
  host.setAttribute("aria-label", description);
  host.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <span class="scene-label scene-client" aria-hidden="true">Client<span class="scene-role">Initiator</span><span class="scene-key" hidden>Key established</span></span>
    <span class="scene-label scene-server" aria-hidden="true">Server<span class="scene-role">Responder</span><span class="scene-key" hidden>Key established</span></span>
    <span class="scene-label scene-store" aria-hidden="true">Verifier store</span>
    <a class="scene-label scene-packet" href="#inspector" hidden></a>
    <p class="scene-graphics-message">3D exchange view unavailable.</p>
  `;

  const store = host.querySelector(".scene-store");
  const packet = host.querySelector(".scene-packet");
  const keys = host.querySelectorAll(".scene-key");
  const board = mountBoard(host);
  let shownStep = null;
  packet.addEventListener("click", () => { if (shownStep) onPacket(shownStep.id); });
  let stored = false;
  let keysReady = false;

  function update({ step, progress, registered, verified }) {
    if (shownStep !== step) {
      shownStep = step;
      packet.hidden = step === null;
      if (step) {
        const isRecord = step.id === "registration";
        const size = Number.isFinite(step.bytes) ? bytes.format(step.bytes) : null;
        const name = isRecord ? "Record" : step.id;
        packet.textContent = size === null ? name : `${name} · ${size} B`;
        const sizeLabel = size === null ? "" : `, ${size} bytes`;
        packet.setAttribute("aria-label", `Inspect ${isRecord ? "registration record" : step.id}${sizeLabel}`);
        packet.dataset.sender = isRecord ? "record" : step.direction;
      }
    }
    const hasVerifier = registered && !verified;
    if (stored !== hasVerifier) {
      stored = hasVerifier;
      store.textContent = stored ? "Verifier stored" : "Verifier store";
      store.dataset.stored = String(stored);
    }
    if (keysReady !== verified) {
      keysReady = verified;
      host.dataset.verified = String(verified);
      for (const key of keys) key.hidden = !verified;
      host.setAttribute("aria-label", verified ? `${description} Both peers established the session key after the server verified msg5.` : description);
    }
    board.update({ step, progress, registered: stored, verified });
  }

  return { update, orbit: board.orbit, resetView: board.resetView };
}
