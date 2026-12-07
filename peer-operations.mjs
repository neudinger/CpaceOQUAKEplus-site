import { diagramHeight, diagramWidth, drawOperation } from "./operation-diagrams.mjs?v=3";

const operations = {
  registration: {
    client: [
      "hybrid", "Create the registration record", "scrypt · X-Wing key generation",
      "Password · client and server IDs · randomness",
      "Salt · verifier (v) · X-Wing public key (pk) · blinding value (kem_blind) · IDs",
    ],
    server: [
      "read", "Read and store the record", "Store the public key and verifier",
      "Registration record (reg_msg)", "Stored record for future logins",
    ],
  },
  start: {
    client: [
      "read", "Send the account ID", "Application lookup request",
      "Demo user ID (U)", "Account lookup request",
    ],
    server: [
      "read", "Look up the account", "Find its registration record",
      "Account ID (U) · stored registration records",
      "Stored salt · fresh session ID (sid) · server ID (S)",
    ],
  },
  LoginStart: {
    client: [
      "hash", "Derive login material", "Check server ID · stretch password with scrypt",
      "Login context (LoginStart) · password · expected server ID",
      "CPace public point (Ya) · local CPace state",
    ],
    server: [
      "random", "Prepare the login context", "Use the stored salt and a fresh session ID",
      "Stored salt · server ID (S) · randomness",
      "Salt · session ID (sid) · server ID (S)",
    ],
  },
  msg1: {
    client: [
      "curve", "Generate the CPace point", "Fresh X25519 scalar · public point Ya",
      "Password-derived material · session context · fresh scalar",
      "Initiator’s public point (Ya)",
    ],
    server: [
      "curve", "Compute CPace and prepare OQUAKE", "Use Ya · prepare its public point Yb",
      "Initiator’s point (Ya) · stored verifier · session context",
      "Responder’s point (Yb) · masked nonce (s) · masked key part (T) · matrix seed (⍴)",
    ],
  },
  msg2: {
    client: [
      "mask", "Recover the OQUAKE key and encapsulate", "Complete CPace with Yb · remove mask",
      "msg2 fields (Yb, s, T, ⍴) · local CPace state",
      "Ciphertext (ct) · intermediate proof (h) · local OQUAKE intermediate",
    ],
    server: [
      "mask", "Generate and mask the public key", "ML-BUA-sKEM-1024 key generation · HKDF mask",
      "CPace intermediate secret · fresh OQUAKE key material",
      "Responder’s point (Yb) · masked nonce (s) · masked key part (T) · matrix seed (⍴)",
    ],
  },
  msg3: {
    client: [
      "lattice", "Encapsulate to the OQUAKE key", "ML-BUA-sKEM-1024 · create ciphertext and proof h",
      "Recovered OQUAKE public key · fresh randomness", "Ciphertext (ct) · intermediate proof (h)",
    ],
    server: [
      "lattice", "Decapsulate and check the proof", "ML-BUA-sKEM-1024 · check the intermediate proof h",
      "Ciphertext (ct) · proof (h) · local OQUAKE private key",
      "Local OQUAKE intermediate · masked X-Wing challenge (enc_c, client_confirm)",
    ],
  },
  msg4: {
    client: [
      "hybrid", "Open the X-Wing challenge", "ML-KEM-768 + X25519 · verify client_confirm",
      "Masked ciphertext (enc_c) · challenge proof (client_confirm) · local login state",
      "Final proof (server_confirm) · local client session key",
    ],
    server: [
      "hybrid", "Create the X-Wing challenge", "ML-KEM-768 + X25519 · mask ciphertext",
      "Registered X-Wing public key · blinding value · OQUAKE intermediate",
      "Masked ciphertext and blinding value (enc_c) · challenge proof (client_confirm)",
    ],
  },
  msg5: {
    client: [
      "hash", "Prepare the final proof", "Generate server_confirm from the agreed secrets",
      "Agreed secrets · handshake transcript", "Final proof (server_confirm)",
    ],
    server: [
      "compare", "Verify the final proof", "Check server_confirm against the expected proof",
      "Final proof (server_confirm) · expected proof",
      "Sign-in verified · server session key derived and cleared",
    ],
  },
};

const rejections = {
  start: ["Account not found", "No registration matches the account ID"],
  msg4: ["X-Wing challenge rejected", "client_confirm did not verify"],
  msg5: ["Final proof rejected", "server_confirm did not verify"],
};

const idle = {
  client: ["idle", "Ready to send", ""],
  server: ["idle", "Waiting for a packet", ""],
};

const phaseLabels = {
  preview: "Preview",
  preparing: "Preparing",
  prepared: "Packet ready",
  send: "Before send",
  transfer: "In transit",
  receive: "On receipt",
  complete: "Step complete",
};
const byteFormat = new Intl.NumberFormat("en-US");

function makePeer(document, role, label, accent) {
  const panel = document.createElement("section");
  panel.className = "peer-operation";
  panel.dataset.role = role;

  const heading = document.createElement("div");
  heading.className = "operation-heading";
  const name = document.createElement("span");
  name.className = "operation-peer";
  name.textContent = label;
  const timing = document.createElement("span");
  timing.className = "operation-timing";
  heading.append(name, timing);

  const canvas = document.createElement("canvas");
  const scale = 2;
  canvas.width = scale * diagramWidth;
  canvas.height = scale * diagramHeight;
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  context?.scale(scale, scale);

  const title = document.createElement("strong");
  title.className = "operation-title";
  const detail = document.createElement("p");
  detail.className = "operation-detail";
  panel.append(heading, canvas, title, detail);

  return { role, accent, panel, timing, title, detail, context, drawing: {} };
}

function text(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function data(element, key, value) {
  if (element.dataset[key] === value) return;
  if (value === undefined) delete element.dataset[key];
  else element.dataset[key] = value;
}

function progressFor(phase, sender, progress) {
  if (phase === "preparing") return 0;
  if (sender) return phase === "send" ? progress : 1;
  if (phase === "receive") return progress;
  return phase === "preview" || phase === "complete" ? 1 : 0;
}

function paint(peer, kind, progress, result) {
  const { context, drawing } = peer;
  if (!context || (drawing.kind === kind && drawing.progress === progress && drawing.result === result)) return;
  drawing.kind = kind;
  drawing.progress = progress;
  drawing.result = result;
  context.clearRect(0, 0, diagramWidth, diagramHeight);
  drawOperation(context, kind, progress, peer.accent, result);
}

function mountExplanation(host) {
  const field = name => host.querySelector(`[data-explanation="${name}"]`);
  const phaseLabel = field("phase");
  const title = field("title");
  const hint = field("idle");
  const details = host.querySelector("dl");
  const input = field("input");
  const output = field("output");
  const packetLabel = field("packet-label");
  const packet = field("packet");

  function packetDescription(symbol, metadata) {
    return `${symbol} · ${byteFormat.format(metadata.bytes)} bytes`;
  }

  return function explain(step, phase, metadata) {
    const active = phase !== "idle";
    const receiving = phase === "receive" || phase === "complete";
    const complete = phase === "complete";
    const role = active && receiving ? (step.direction === "client" ? "server" : "client") : step?.direction;
    const result = receiving ? metadata?.outcome : undefined;
    data(host, "phase", phase);
    data(host, "step", active ? step.id : undefined);
    data(host, "peer", active ? role : undefined);
    data(host, "outcome", result);
    phaseLabel.hidden = details.hidden = !active;
    hint.hidden = active;
    if (!active) {
      text(title, "Peer inputs and outputs");
      for (const element of [phaseLabel, input, output, packet]) text(element, "");
      return;
    }

    const [, action, , inputs, outputs] = operations[step.id][role];
    const rejection = result === "rejected" ? rejections[step.id] : undefined;
    const prepared = phase === "prepared" || phase === "transfer";
    const peerName = role === "client" ? "Client" : "Server";
    text(phaseLabel, `${peerName} · ${step.symbol} · ${phaseLabels[phase]}`);
    text(title, rejection?.[0] ?? action);
    text(input, inputs);
    text(output, prepared || complete ? rejection?.[1] ?? outputs : "—");
    text(packetLabel, receiving ? "Next packet" : "Across the channel");
    const next = metadata?.next;
    const wire = complete ? (next ? packetDescription(next.id, next) : "None")
      : prepared && metadata ? packetDescription(step.symbol, metadata)
      : "—";
    text(packet, wire);
  };
}

export function mountPeerOperations(host, explanation) {
  const document = host.ownerDocument;
  const style = getComputedStyle(host);
  const peers = [
    makePeer(document, "client", "Client", style.getPropertyValue("--client").trim()),
    makePeer(document, "server", "Server", style.getPropertyValue("--server").trim()),
  ];
  host.replaceChildren(...peers.map(peer => peer.panel));
  const explain = mountExplanation(explanation);
  let displayed = {};

  function update(step, phase, progress = 1, metadata) {
    const hasOperation = phase !== "idle" && Object.hasOwn(operations, step?.id);
    const id = hasOperation ? step.id : "";
    const stage = hasOperation ? phase : "idle";
    const receipt = stage === "receive" || stage === "complete" ? metadata?.outcome : undefined;
    const restage = displayed.id !== id || displayed.stage !== stage || displayed.metadata !== metadata;
    if (restage) {
      displayed = { id, stage, metadata };
      data(host, "step", id);
      data(host, "phase", stage);
      explain(step, stage, metadata);
    }

    for (const peer of peers) {
      const sender = hasOperation && peer.role === step.direction;
      const rejected = !sender && receipt === "rejected";
      const [kind, title, detail] = (operations[id] ?? idle)[peer.role];
      if (restage) {
        const active = sender ? stage === "preparing" || stage === "send" : stage === "receive";
        const rejection = rejected ? rejections[id] : undefined;
        data(peer.panel, "active", active ? "true" : undefined);
        data(peer.panel, "outcome", rejected ? "rejected" : undefined);
        data(peer.panel, "operation", kind);
        text(peer.timing, hasOperation ? (sender ? "Before send" : "On receipt") : "Idle");
        text(peer.title, rejection?.[0] ?? title);
        text(peer.detail, rejection?.[1] ?? detail);
      }

      let result;
      if (sender || receipt) result = rejected ? "rejected" : "accepted";
      paint(peer, kind, progressFor(stage, sender, progress), result);
    }
  }

  update(null, "idle");
  return { update };
}
