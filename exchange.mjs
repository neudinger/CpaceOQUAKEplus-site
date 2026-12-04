const workerUrl = new URL("./peer.worker.mjs?v=2", import.meta.url);
const initiator = "initiator";
const responder = "responder";
const responderPackets = new Set(["LoginStart", "msg2", "msg4"]);
const outcomes = new Set(["delivered", "registered", "rejected", "verified"]);
const userIdLimit = 128; // CPACE_MAX_IDENTITY_LEN in the bundled Wasm runtime.

function aborted() {
  return new DOMException("Exchange reset.", "AbortError");
}

function createPeers(userId) {
  const workers = new Map();
  const waiting = new Map();
  const shutdownTimers = new Map();
  let stopped;

  function close(reason = aborted()) {
    if (stopped) return;
    stopped = reason;
    for (const { reject } of waiting.values()) reject(reason);
    waiting.clear();
    for (const [role, worker] of workers) {
      try {
        worker.postMessage({ type: "close" });
        // Let the worker wipe its state before terminating an unresponsive worker.
        shutdownTimers.set(role, setTimeout(() => worker.terminate(), 3000));
      } catch {
        worker.terminate();
      }
    }
  }

  function spawn(role) {
    const worker = new Worker(workerUrl, { type: "module", name: role });
    workers.set(role, worker);
    worker.addEventListener("message", ({ data }) => {
      if (data?.type === "closed") {
        clearTimeout(shutdownTimers.get(role));
        shutdownTimers.delete(role);
        worker.terminate();
        if (!stopped) close(new Error("A peer worker closed during the exchange."));
        return;
      }
      if (stopped) return;
      if (data?.type === "error") {
        close(Object.assign(new Error(data.message), { code: data.code }));
        return;
      }
      const reply = waiting.get(role);
      if (!reply || reply.type !== data?.type) {
        close(new Error("Unexpected peer worker response."));
        return;
      }
      waiting.delete(role);
      reply.resolve(data);
    });
    worker.addEventListener("error", (event) => {
      event.preventDefault();
      close(new Error("The " + role + " worker could not run."));
    });
    worker.addEventListener("messageerror", () => close(new Error("Could not read the peer worker response.")));
  }

  function request(role, command, type, transfer = []) {
    if (stopped) return Promise.reject(stopped);
    return new Promise((resolve, reject) => {
      waiting.set(role, { type, resolve, reject });
      try {
        workers.get(role).postMessage(command, transfer);
      } catch (error) {
        close(error);
      }
    });
  }

  try {
    spawn(initiator);
    spawn(responder);
    const { port1, port2 } = new MessageChannel();
    const ready = Promise.all([
      request(initiator, { type: "open", role: initiator, port: port1, userId }, "ready", [port1]),
      request(responder, { type: "open", role: responder, port: port2, userId }, "ready", [port2]),
    ]);
    return { ready, request, close };
  } catch (error) {
    close(error);
    throw error;
  }
}

function packetInfo(data) {
  if (typeof data?.id !== "string" || !Number.isSafeInteger(data.bytes) || data.bytes < 1) {
    throw new Error("Invalid packet metadata.");
  }
  return Object.freeze({ id: data.id, bytes: data.bytes });
}

export function createExchange() {
  const events = [];
  let peers;
  let operation;
  let next = null;
  let registered = false;
  let authenticated = false;

  function reset(reason) {
    if (operation?.password?.byteLength) operation.password.fill(0);
    peers?.close(reason);
    peers = undefined;
    operation = undefined;
    next = null;
    registered = false;
    authenticated = false;
    events.length = 0;
  }

  async function run(action, password) {
    const active = { password };
    operation = active;
    const requireActive = () => {
      if (operation !== active) throw aborted();
    };
    try {
      const result = await action(requireActive);
      requireActive();
      return result;
    } catch (error) {
      requireActive();
      reset(error);
      throw error;
    } finally {
      if (operation === active) operation = undefined;
    }
  }

  // The caller gives this operation exclusive ownership of the password bytes.
  async function start(type, userId, password) {
    if (!(password instanceof Uint8Array)) throw new TypeError("Expected password bytes.");
    try {
      const login = type === "login";
      if (!password.byteLength || operation || next || authenticated || registered !== login) return false;
      if (!(userId instanceof Uint8Array)) throw new TypeError("Expected user ID bytes.");
      if (!userId.byteLength || userId.byteLength > userIdLimit) {
        throw Object.assign(new RangeError(`User ID must be 1–${userIdLimit} bytes.`), { code: "USER_ID_LENGTH" });
      }
      if (!(password.buffer instanceof ArrayBuffer) || password.byteLength !== password.buffer.byteLength) {
        throw new TypeError("Expected an owned password buffer.");
      }
      if (password.byteLength > 0xffff) {
        throw Object.assign(new RangeError("Password exceeds the 65,535-byte limit."), { code: "INPUT_CAPACITY" });
      }
      const identity = new Uint8Array(userId);
      return await run(async (requireActive) => {
        peers ??= createPeers(identity);
        await peers.ready;
        requireActive();
        const command = login ? { type, userId: identity, password } : { type, password };
        const reply = await peers.request(initiator, command, "prepared", [password.buffer]);
        requireActive();
        next = packetInfo(reply.next);
        if (login) events.length = 1;
        return true;
      }, password);
    } finally {
      // Successful transfer detaches this view. The initiator worker wipes it.
      if (password.byteLength) password.fill(0);
    }
  }

  return {
    startRegistration: (userId, password) => start("register", userId, password),
    startLogin: (userId, password) => start("login", userId, password),
    async advance() {
      if (operation || !next) return null;
      const { id, bytes } = next;
      const role = responderPackets.has(id) ? responder : initiator;
      return run(async (requireActive) => {
        const reply = await peers.request(role, { type: "deliver", id }, "delivered");
        requireActive();
        const { outcome } = reply;
        if (reply.id !== id || !outcomes.has(outcome) ||
          (outcome === "verified" && id !== "msg5")) {
          throw new Error("Invalid packet delivery result.");
        }
        next = reply.next === null ? null : packetInfo(reply.next);
        const event = Object.freeze({ id, bytes, outcome, next });
        events.push(event);
        if (outcome === "registered") registered = true;
        if (outcome === "verified") {
          authenticated = true;
          peers.close();
          peers = undefined;
        }
        return event;
      });
    },
    snapshot() {
      return { registered, authenticated, running: Boolean(operation || next), next, events: events.slice() };
    },
    reset: () => reset(),
  };
}
