const serverId = new TextEncoder().encode("bob");
const loading = new AbortController();
let role;
let channel;
let peer;
let passwordForLogin;
let outgoing;
let sentId;
let closed = false;

function wipe(bytes) {
  if (bytes?.byteLength) bytes.fill(0);
}

function close() {
  if (closed) return;
  closed = true;
  loading.abort();
  wipe(passwordForLogin);
  wipe(outgoing?.packet);
  passwordForLogin = undefined;
  outgoing = undefined;
  channel?.close();
  try {
    peer?.close();
  } finally {
    self.postMessage({ type: "closed" });
    self.close();
  }
}

function failed(error, opening = false) {
  if (closed) return;
  const code = error?.code === 4 ? "ENTROPY" : opening ? "WASM_LOAD" : "PEER_RUNTIME";
  const message = code === "ENTROPY" ? "Secure randomness is unavailable."
    : opening ? "Could not load the " + role + " WebAssembly."
    : "The " + role + " worker could not complete the exchange.";
  self.postMessage({ type: "error", code, message });
  close();
}

function queue(id, packet) {
  if (outgoing) {
    wipe(packet);
    throw new Error("An outgoing packet is already pending.");
  }
  outgoing = { id, packet };
  return { id, bytes: packet.byteLength };
}

function prepare({ type, userId, password }) {
  if (role !== "initiator" || outgoing || sentId || passwordForLogin) {
    throw new Error("The initiator is not ready to start.");
  }
  if (type === "login") {
    passwordForLogin = password;
    return queue("start", userId);
  }
  try {
    return queue("registration", peer.step("register", { password }));
  } finally {
    wipe(password);
  }
}

function initLogin(loginStart) {
  const password = passwordForLogin;
  passwordForLogin = undefined;
  try {
    return peer.step("init", { password, loginStart });
  } finally {
    wipe(password);
  }
}

function receive(id, packet) {
  let next = null;
  let outcome = "delivered";
  try {
    switch (id) {
      case "registration":
        if (peer.register(packet) !== true) throw new Error("Registration failed.");
        outcome = "registered";
        break;
      case "start":
        try {
          next = queue("LoginStart", peer.auth(id, packet));
        } catch (error) {
          if (error?.code !== 1 || error.message !== "Unknown user identity") throw error;
          outcome = "rejected";
        }
        break;
      case "LoginStart":
        next = queue("msg1", initLogin(packet));
        break;
      case "msg1":
        next = queue("msg2", peer.auth(id, packet));
        break;
      case "msg2":
        next = queue("msg3", peer.step("advance", { packet }));
        break;
      case "msg3":
        next = queue("msg4", peer.auth(id, packet));
        break;
      case "msg4": {
        let confirmation;
        try {
          confirmation = peer.step("finish", { packet });
        } catch (error) {
          // The binding reports a rejected confirmation as code 1 at this step.
          if (error?.code !== 1) throw error;
          outcome = "rejected";
          break;
        }
        next = queue("msg5", confirmation);
        break;
      }
      case "msg5":
        outcome = peer.auth(id, packet) === true ? "verified" : "rejected";
        break;
      default:
        throw new Error("Unexpected packet stage.");
    }
  } finally {
    wipe(packet);
  }
  channel.postMessage({ type: "delivered", id, outcome, next });
}

function send(id) {
  if (outgoing?.id !== id || sentId) throw new Error("Unexpected outgoing packet stage.");
  const { packet } = outgoing;
  outgoing = undefined;
  sentId = id;
  try {
    channel.postMessage({ type: "packet", id, packet }, [packet.buffer]);
  } finally {
    // When posting fails, this worker still owns the bytes.
    wipe(packet);
  }
}

function onPeerMessage({ data }) {
  try {
    if (data.type === "packet") {
      receive(data.id, data.packet);
      return;
    }
    const { id, outcome, next } = data;
    if (data.type !== "delivered" || sentId !== id) throw new Error("Unexpected delivery acknowledgment.");
    sentId = undefined;
    if (id === "start" && outcome === "rejected") {
      wipe(passwordForLogin);
      passwordForLogin = undefined;
    }
    if (id === "msg5") peer.reset(); // Erase the local key after the responder's decision.
    self.postMessage({ type: "delivered", id, outcome, next });
  } catch (error) {
    failed(error);
  }
}

async function open(data) {
  role = data.role;
  channel = data.port;
  const identities = { userId: data.userId, serverId };
  const side = role === "initiator" ? "client" : "server";
  const [binding, response] = await Promise.all([
    import("./wasm/cpace_oquake_plus/" + side + ".mjs"),
    fetch(new URL("./wasm/cpace_oquake_plus_" + side + ".wasm", import.meta.url), { signal: loading.signal }),
  ]);
  if (!response.ok) throw new Error("Could not fetch WebAssembly.");
  const module = await WebAssembly.compile(await response.arrayBuffer());
  if (closed) return;
  peer = role === "initiator" ? await binding.createInitiator(module, identities)
    : await binding.createResponder(module, identities);
  if (closed) {
    peer.close();
    return;
  }
  channel.onmessage = onPeerMessage;
  channel.onmessageerror = failed;
  self.postMessage({ type: "ready" });
}

self.addEventListener("message", async ({ data }) => {
  try {
    if (closed) {
      wipe(data.password);
      return;
    }
    switch (data.type) {
      case "open":
        await open(data);
        break;
      case "register":
      case "login":
        self.postMessage({ type: "prepared", next: prepare(data) });
        break;
      case "deliver":
        send(data.id);
        break;
      case "close":
        close();
        break;
      default:
        throw new Error("Unexpected peer worker command.");
    }
  } catch (error) {
    wipe(data?.password);
    failed(error, data?.type === "open");
  }
});
self.addEventListener("messageerror", failed);
