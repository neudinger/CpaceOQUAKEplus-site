import { diagramHeight, diagramWidth, drawOperation } from "./operation-diagrams.mjs";

const operations = {
  registration: {
    client: ["hybrid", "Create the registration record", "scrypt · X-Wing key generation"],
    server: ["read", "Read and store the record", "Store the public key and verifier"],
  },
  start: {
    client: ["read", "Send the account ID", "Application lookup request"],
    server: ["read", "Look up the account", "Find its registration record"],
  },
  LoginStart: {
    client: ["hash", "Derive login material", "Check server ID · stretch password with scrypt"],
    server: ["random", "Generate a fresh session ID", "Return the stored salt and server ID"],
  },
  msg1: {
    client: ["curve", "Generate the CPace point", "Fresh X25519 scalar · public point Ya"],
    server: ["curve", "Compute its CPace secret", "Use Ya · prepare its public point Yb"],
  },
  msg2: {
    client: ["mask", "Recover the OQUAKE public key", "Complete CPace with Yb · remove mask"],
    server: ["mask", "Generate and mask the public key", "ML-BUA-sKEM-1024 key generation · HKDF mask"],
  },
  msg3: {
    client: ["lattice", "Encapsulate to OQUAKE key", "ML-KEM-1024 · create ciphertext and proof h"],
    server: ["lattice", "Decapsulate and check proof", "ML-KEM-1024 · recover the secret and check h"],
  },
  msg4: {
    client: ["hybrid", "Open the X-Wing challenge", "ML-KEM-768 + X25519 · verify client_confirm"],
    server: ["hybrid", "Create the X-Wing challenge", "ML-KEM-768 + X25519 · mask ciphertext"],
  },
  msg5: {
    client: ["hash", "Prepare the final proof", "Generate server_confirm from the agreed secrets"],
    server: ["compare", "Verify the final proof", "Check server_confirm against the expected proof"],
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

export function mountPeerOperations(host) {
  const document = host.ownerDocument;
  const peers = [
    makePeer(document, "client", "Client", "#a7e8da"),
    makePeer(document, "server", "Server", "#d3c4ff"),
  ];
  host.replaceChildren(...peers.map(peer => peer.panel));
  let displayed = {};

  function update(step, phase, progress = 1, outcome) {
    const hasOperation = phase !== "idle" && Object.hasOwn(operations, step?.id);
    const id = hasOperation ? step.id : "";
    const stage = hasOperation ? phase : "idle";
    const receipt = stage === "receive" || stage === "complete" ? outcome : undefined;
    const restage = displayed.id !== id || displayed.stage !== stage || displayed.receipt !== receipt;
    if (restage) {
      displayed = { id, stage, receipt };
      data(host, "step", id);
      data(host, "phase", stage);
    }

    for (const peer of peers) {
      const sender = hasOperation && peer.role === step.direction;
      const rejected = !sender && receipt === "rejected";
      const [kind, title, detail] = (operations[id] ?? idle)[peer.role];
      if (restage) {
        const active = sender ? stage === "send" : stage === "receive";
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
