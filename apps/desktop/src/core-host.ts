/**
 * Core runtime running in an Electron utilityProcess (off the main thread and the UI).
 * Talks to the main process through process.parentPort and to each renderer through a MessagePort.
 */
import {
  BrowserFrameConnection, createLogger, type BrowserBridge, type BrowserSession, type BrowserSessionEvents,
  type BrowserSessionOptions, type KeyKeeper,
} from "@tavern/core";
import { createHost, subscribeEncoded, type Host } from "@tavern/host";
import { pokeidle } from "@tavern/pokeidle";
import type { CoreToMain, MainToCore, PortIn } from "./ipc.ts";

void BrowserFrameConnection; // re-exported for game modules; keeps the import side-effect free
const log = createLogger("core");

// Electron's utility process API (typed loosely to keep this file free of electron types)
interface ParentPort {
  postMessage(m: unknown): void;
  on(ev: "message", cb: (e: { data: MainToCore; ports: MessagePortLike[] }) => void): void;
}
interface MessagePortLike {
  postMessage(m: unknown): void;
  on(ev: "message", cb: (e: { data: PortIn }) => void): void;
  on(ev: "close", cb: () => void): void;
  start(): void;
}
const parent = (process as unknown as { parentPort: ParentPort }).parentPort;
const send = (m: CoreToMain) => parent.postMessage(m);

// ---------------------------------------------------------------- RPC to main
let rpcSeq = 1;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
function rpc<T = unknown>(method: string, ...args: unknown[]): Promise<T> {
  const id = rpcSeq++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    send({ t: "rpc", id, method, args });
  });
}

// ---------------------------------------------------------------- browser bridge
const browserEvents = new Map<string, BrowserSessionEvents>();
let sidSeq = 1;
const browserAvailable = process.env.TAVERN_BROWSER_AVAILABLE === "1";

const browser: BrowserBridge = {
  available: () => browserAvailable,
  async open(opts: BrowserSessionOptions, events: BrowserSessionEvents): Promise<BrowserSession> {
    const sid = `b${sidSeq++}`;
    browserEvents.set(sid, events);
    try {
      await rpc("browser.open", sid, opts);
    } catch (e) {
      browserEvents.delete(sid);
      throw e;
    }
    return {
      send: (data) => rpc("browser.send", sid, data).then(() => undefined),
      readLocalStorage: (key) => rpc<string | null>("browser.read", sid, key),
      show: () => void rpc("browser.show", sid).catch(() => {}),
      hide: () => void rpc("browser.hide", sid).catch(() => {}),
      setBanner: (text, tone) => void rpc("browser.banner", sid, text, tone).catch(() => {}),
      close: async () => {
        browserEvents.delete(sid);
        await rpc("browser.close", sid).catch(() => {});
      },
    };
  },
};

function onBrowserEvent(sid: string, ev: string, args: unknown[]) {
  const h = browserEvents.get(sid);
  if (!h) return;
  switch (ev) {
    case "in": return h.onFrameIn(String(args[0]));
    case "out": return h.onFrameOut(String(args[0]));
    case "open": return h.onSocketOpen();
    case "close": return h.onSocketClose((args[0] as number) ?? null, String(args[1] ?? ""));
    case "input": return h.onUserInput();
    case "closed":
      browserEvents.delete(sid);
      return h.onWindowClosed();
  }
}

// ---------------------------------------------------------------- key keeper (OS-protected DEK)
const keeper: KeyKeeper = {
  available: () => process.env.TAVERN_KEEPER_AVAILABLE === "1",
  save: (dek) => rpc("keeper.save", Buffer.from(dek).toString("base64")).then(() => undefined),
  load: async () => {
    const b64 = await rpc<string | null>("keeper.load");
    return b64 ? new Uint8Array(Buffer.from(b64, "base64")) : null;
  },
  clear: () => rpc("keeper.clear").then(() => undefined),
};

// ---------------------------------------------------------------- main loop
let host: Host | null = null;
const queued: Array<{ data: MainToCore; ports: MessagePortLike[] }> = [];

function attachPort(port: MessagePortLike) {
  const wanted = new Map<number, string>();
  const subs = new Map<number, () => void>();
  const subscribeOne = (sid: number, topic: string) => {
    if (!host || host.vault.status() !== "unlocked") return;
    subs.get(sid)?.();
    try {
      subs.set(sid, subscribeEncoded(host.hub, topic, (msg) => port.postMessage({ t: "msg", sid, msg })));
    } catch (e) {
      log.exception(`subscribe ${topic} failed`, e);
    }
  };
  const unsubscribeAll = () => {
    subs.forEach((off) => off());
    subs.clear();
  };
  const offVault = host?.vault.onChange((status) => {
    if (status === "unlocked") {
      for (const [sid, topic] of wanted) subscribeOne(sid, topic);
    } else {
      unsubscribeAll();
    }
  });
  port.on("message", ({ data }) => {
    if (!host || !data || typeof data.sid !== "number") return;
    if (data.t === "sub" && typeof data.topic === "string") {
      wanted.set(data.sid, data.topic);
      subscribeOne(data.sid, data.topic);
    } else if (data.t === "unsub") {
      wanted.delete(data.sid);
      subs.get(data.sid)?.();
      subs.delete(data.sid);
    }
  });
  port.on("close", () => {
    offVault?.();
    wanted.clear();
    unsubscribeAll();
  });
  port.start();
}

async function handle(data: MainToCore, ports: MessagePortLike[]) {
  if (!host) {
    queued.push({ data, ports });
    return;
  }
  switch (data.t) {
    case "req": {
      try {
        const res = await host.router.handle(data.req);
        host.vault.touch();
        send({ t: "res", id: data.id, status: res.status, body: res.body, headers: res.headers });
      } catch (e) {
        log.exception("req failed", e);
        send({ t: "res", id: data.id, status: 500, body: { detail: "internal error" }, headers: {} });
      }
      break;
    }
    case "port":
      if (ports[0]) attachPort(ports[0]);
      break;
    case "browser.ev":
      onBrowserEvent(data.sid, data.ev, data.args);
      break;
    case "shutdown":
      await host.stop();
      process.exit(0);
  }
}

parent.on("message", ({ data, ports }) => {
  if (data.t === "rpc.res") {
    const p = pending.get(data.id);
    if (!p) return;
    pending.delete(data.id);
    data.ok ? p.resolve(data.value) : p.reject(new Error(data.error ?? "rpc failed"));
    return;
  }
  void handle(data, ports).catch((e) => log.exception("message failed", e));
});

(async () => {
  const dataDir = process.env.TAVERN_DATA_DIR!;
  host = await createHost({
    dataDir,
    games: [pokeidle],
    browser,
    keeper,
    appVersion: process.env.TAVERN_APP_VERSION,
  });
  send({ t: "ready", vault: host.vault.status() });
  log.info(`core pronto (cofre: ${host.vault.status()})`);
  for (const q of queued.splice(0)) await handle(q.data, q.ports);
})().catch((e) => {
  log.exception("core failed to start", e);
  process.exit(1);
});
