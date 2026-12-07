import { createExchange } from "./exchange.mjs?v=3";
import { mountMessageStructure } from "./message-structure.mjs?v=5";
import { steps } from "./messages.mjs?v=3";
import { mountScene } from "./scene.mjs?v=3";
import { mountPeerOperations } from "./peer-operations.mjs?v=4";

const byId = id => document.getElementById(id);
const demo = createExchange();
const definitions = new Map(steps.map(step => [step.id, step]));
const registration = steps[0];
const scene = mountScene(byId("scene"), selectTransfer);
const sceneCaption = byId("scene-caption");
const operations = mountPeerOperations(byId("peer-operations"), byId("peer-explanation"));
const form = byId("action-form");
const userId = byId("userId");
const password = byId("password");
const reveal = byId("show-password");
const primary = byId("primary");
const reset = byId("reset");
const status = byId("status");
const timeline = byId("timeline");
const showMessageStructure = mountMessageStructure(byId("inspector"));
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const bytes = new Intl.NumberFormat("en-US");
const utf8 = new TextEncoder();
const modes = document.querySelectorAll("[data-mode]");

let mode = "auto";
let selected = registration.id;
let follow = true;
let busy = null;
let generation = 0;
let animationId = 0;
let frame = 0;
let autoAdvance;
let prompt = "";
let failed = false;

function name({ id }) {
  return id === registration.id ? "Record" : id;
}

function direction(step) {
  return step.direction === "client" ? "Client → Server" : "Server → Client";
}

function outcomeLabel(step, event) {
  if (!event) return "Preview";
  if (event.outcome === "registered") return "Registration stored";
  if (event.outcome === "verified") return "Server verified msg5";
  if (event.outcome === "rejected") return `${step.direction === "server" ? "Client" : "Server"} rejected ${step.id}`;
  return "Delivered";
}

function packetFor(step, event) {
  return { id: step.id, direction: step.direction, bytes: event.bytes };
}

function localScene(step, progress = 0, state = demo.snapshot()) {
  scene.update({ step, progress, registered: state.registered, verified: state.authenticated });
}

function stopMotion() {
  animationId++;
  cancelAnimationFrame(frame);
}

function animateProgress(duration, paint, completed) {
  const id = animationId;
  if (motion.matches) {
    paint(1);
    completed();
    return;
  }
  const start = performance.now();
  paint(0);
  function tick(now) {
    if (id !== animationId) return;
    const progress = Math.min(1, (now - start) / duration);
    paint(progress);
    if (progress < 1) frame = requestAnimationFrame(tick);
    else completed();
  }
  frame = requestAnimationFrame(tick);
}

function animateTransfer(step, packet, state, kind, completed) {
  stopMotion();
  const prefix = kind === "replay" ? "Replay · " : "";
  sceneCaption.textContent = prefix + name(step) + " · Before send";
  localScene(null, 0, state);
  animateProgress(450, progress => operations.update(step, "send", progress), () => {
    sceneCaption.textContent = prefix + name(step) + " · " + direction(step);
    operations.update(step, "transfer", 1, packet);
    animateProgress(900, progress => localScene(packet, progress, state), completed);
  });
}

function animateReceiver(step, event, completed) {
  animateProgress(450, progress => operations.update(step, "receive", progress, event), completed);
}

function eventFor(state, id) {
  return state.events.find(event => event.id === id);
}

function selectTransfer(id) {
  const state = demo.snapshot();
  selected = id;
  follow = false;
  renderInspector(state);
  return state;
}

function showSelection(step, event, state) {
  localScene(event ? packetFor(step, event) : null, event ? 1 : 0, state);
  operations.update(step, event ? "complete" : "preview", 1, event);
  sceneCaption.textContent = !event ? `Preview · ${name(step)}`
    : event.outcome === "delivered" ? `${name(step)} delivered`
    : outcomeLabel(step, event);
}

function renderInspector(state) {
  showMessageStructure(definitions.get(selected), eventFor(state, selected));
  for (const [index, step] of steps.entries()) {
    const button = timeline.children[index];
    const event = eventFor(state, step.id);
    const size = event ? bytes.format(event.bytes) : "";
    button.dataset.seen = String(Boolean(event));
    button.dataset.outcome = event?.outcome ?? "";
    button.querySelector(".byte-count").textContent = event ? `${size} B` : "";
    button.setAttribute("aria-pressed", String(step.id === selected));
    button.title = (event ? "Inspect delivery" : "Preview transfer") + " · " + step.title;
    const sizeLabel = event ? `, ${size} bytes` : "";
    button.setAttribute("aria-label", `${name(step)}, ${direction(step)}${sizeLabel}, ${outcomeLabel(step, event)}`);
  }
}

function render() {
  const state = demo.snapshot();
  const { registered, running, next } = state;
  const authenticated = state.authenticated && busy !== "delivering";
  renderInspector(state);
  byId("credentials").hidden = authenticated;
  byId("success").hidden = !authenticated;
  primary.hidden = authenticated;
  reset.textContent = authenticated ? "Restart demo" : "Reset demo";
  reset.hidden = !registered && !running && !busy;
  password.disabled = Boolean(busy || running || authenticated);
  userId.disabled = password.disabled;
  password.placeholder = registered ? "Re-enter your demo password" : "Enter a demo password";
  reveal.disabled = password.disabled;
  primary.disabled = Boolean(busy || (running && mode === "auto"));
  const action = busy === "preparing" ? "Preparing…"
    : running && mode === "auto" ? "Running exchange…"
    : busy === "delivering" ? "Delivering…"
    : next ? "Deliver " + name(next)
    : registered ? "Sign in" : "Register";
  byId("action-text").textContent = action;
  if (status.textContent !== prompt) status.textContent = prompt;
  status.dataset.outcome = failed ? "error" : "";
  for (const button of modes) {
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  }
}

function queuePrompt(next) {
  return mode === "auto" ? "Following the live exchange." : "Ready to deliver " + name(next) + ".";
}

function exchangeFailed(stage, error) {
  const state = demo.snapshot();
  selected = state.registered ? "start" : registration.id;
  follow = true;
  if (error?.code === "WASM_LOAD") {
    prompt = "WebAssembly could not load. Check that both WebAssembly files are available from the demo’s web server.";
  } else if (error?.code === "INPUT_CAPACITY") {
    prompt = "This password is too long for the demo. Try a shorter invented password.";
  } else if (error?.code === "USER_ID_LENGTH") {
    prompt = error.message;
  } else if (error?.code === "ENTROPY") {
    prompt = "The browser could not generate secure random values. Reload the demo and try again.";
  } else {
    const retry = state.registered ? "Re-enter your demo password to retry." : "Register a demo password to try again.";
    prompt = `${stage} could not complete. ${retry}`;
  }
  failed = true;
  sceneCaption.textContent = "Exchange stopped";
  localScene(null, 0, state);
  operations.update(null, "idle");
  render();
  if (!password.disabled) (error?.code === "USER_ID_LENGTH" ? userId : password).focus();
}

async function runWorker(stage, operation, completed) {
  const current = generation;
  let result;
  try {
    result = await operation();
  } catch (error) {
    if (current !== generation) return;
    busy = null;
    exchangeFailed(stage, error);
    return;
  }
  if (current !== generation) return;
  completed(result);
}

function finishDelivery(step, event) {
  busy = null;
  const after = demo.snapshot();
  failed = event.outcome === "rejected";
  if (event.outcome === "registered") prompt = "Registration stored. Re-enter your demo password to sign in.";
  else if (event.outcome === "verified") prompt = "Select a delivered transfer to replay it.";
  else if (failed && event.id === "start") prompt = "Unknown user ID. Enter the ID you registered and try again.";
  else if (failed && event.id === "msg4") prompt = "Client rejected msg4. Try again with the password you registered.";
  else if (failed) prompt = "Server rejected msg5. Start a new sign-in.";
  else prompt = queuePrompt(after.next);
  showSelection(step, event, after);
  render();
  if (failed && event.id === "start") userId.focus();
  if (after.running && mode === "auto") {
    autoAdvance = setTimeout(() => {
      if (mode === "auto") deliver();
    }, 1250);
  }
}

function deliver() {
  clearTimeout(autoAdvance);
  const state = demo.snapshot();
  if (busy || !state.running || !state.next) return;
  const step = definitions.get(state.next.id);
  const stage = name(step) + " delivery";
  busy = "delivering";
  if (follow) selected = step.id;
  animateTransfer(step, packetFor(step, state.next), state, "delivery", () => {
    sceneCaption.textContent = name(step) + " · On receipt";
    operations.update(step, "receive", 0);
    runWorker(stage, () => demo.advance(), event => {
      if (!event) {
        busy = null;
        exchangeFailed(stage);
        return;
      }
      animateReceiver(step, event, () => finishDelivery(step, event));
    });
  });
  render();
}

function clearPassword() {
  password.value = "";
  password.type = "password";
  reveal.setAttribute("aria-pressed", "false");
  reveal.setAttribute("aria-label", "Show demo password");
}

form.addEventListener("submit", event => {
  event.preventDefault();
  if (busy) return;
  const before = demo.snapshot();
  if (before.running) {
    deliver();
    return;
  }
  if (before.authenticated || !userId.value || !password.value) return;
  const userIdBytes = utf8.encode(userId.value);
  const passwordBytes = utf8.encode(password.value);
  clearPassword();
  stopMotion();
  busy = "preparing";
  failed = false;
  follow = true;
  selected = before.registered ? "start" : registration.id;
  prompt = before.registered ? "Preparing the sign-in." : "Preparing the registration record.";
  sceneCaption.textContent = prompt;
  localScene(null, 0, before);
  operations.update(definitions.get(selected), "preparing");
  render();
  const stage = before.registered ? "Sign-in setup" : "Registration setup";
  const start = before.registered ? demo.startLogin : demo.startRegistration;
  runWorker(stage, () => start(userIdBytes, passwordBytes), started => {
    busy = null;
    if (!started) {
      exchangeFailed(stage);
      return;
    }
    const state = demo.snapshot();
    const step = definitions.get(state.next.id);
    prompt = queuePrompt(state.next);
    sceneCaption.textContent = name(step) + " prepared";
    localScene(packetFor(step, state.next), 0, state);
    operations.update(step, "prepared", 1, state.next);
    render();
    if (mode === "auto") deliver();
  });
});

for (const step of steps) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "transfer";
  button.setAttribute("aria-controls", "inspector");
  const label = document.createElement("strong");
  label.textContent = name(step);
  const sender = document.createElement("small");
  sender.textContent = step.direction === "client" ? "Client →" : "← Server";
  const size = document.createElement("span");
  size.className = "byte-count";
  button.append(label, sender, size);
  button.addEventListener("click", () => {
    const state = selectTransfer(step.id);
    if (busy) return;
    const event = eventFor(state, step.id);
    if (!state.running && event) {
      const packet = packetFor(step, event);
      animateTransfer(step, packet, state, "replay", () => {
        sceneCaption.textContent = "Replay · " + name(step) + " · On receipt";
        animateReceiver(step, event, () => {
          operations.update(step, "complete", 1, event);
          sceneCaption.textContent = "Replayed " + name(step);
        });
      });
    } else {
      stopMotion();
      showSelection(step, event, state);
    }
  });
  timeline.append(button);
}

for (const button of modes) {
  button.addEventListener("click", () => {
    mode = button.dataset.mode;
    const state = demo.snapshot();
    if (state.next && !busy) prompt = queuePrompt(state.next);
    render();
    if (mode === "auto") deliver();
  });
}
reveal.addEventListener("click", () => {
  const visible = password.type === "password";
  password.type = visible ? "text" : "password";
  reveal.setAttribute("aria-pressed", String(visible));
  reveal.setAttribute("aria-label", visible ? "Hide demo password" : "Show demo password");
});
reset.addEventListener("click", () => {
  generation++;
  clearTimeout(autoAdvance);
  stopMotion();
  demo.reset();
  userId.value = userId.defaultValue;
  clearPassword();
  busy = null;
  selected = registration.id;
  follow = true;
  prompt = "";
  failed = false;
  sceneCaption.textContent = "Ready for registration";
  localScene(null);
  operations.update(null, "idle");
  render();
  userId.focus();
});
byId("orbit-left").addEventListener("click", () => scene.orbit(-0.2));
byId("orbit-right").addEventListener("click", () => scene.orbit(0.2));
byId("reset-view").addEventListener("click", () => scene.resetView());
localScene(null);
render();
