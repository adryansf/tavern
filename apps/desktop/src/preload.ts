/** Preload of the main UI window: exposes `window.tavern` (streams over a MessagePort to the core + Navegador deck bridge). */
import { contextBridge, ipcRenderer } from "electron";
// hookupIpc(namespace) fica no ponto de entrada "namespaced" (o "/preload" só registra o namespace padrão).
import { hookupIpc } from "@sentry/electron/preload-namespaced";

hookupIpc("tavern-sentry");

type Cb = (msg: unknown) => void;
let port: MessagePort | null = null;
let nextSid = 1;
const subs = new Map<number, { topic: string; cb: Cb }>();

function post(m: unknown) {
  port?.postMessage(m);
}

ipcRenderer.on("tavern:port", (e) => {
  port?.close();
  port = e.ports[0] ?? null;
  if (!port) return;
  port.onmessage = (ev: MessageEvent) => {
    const m = ev.data as { t: string; sid: number; msg: unknown };
    if (m?.t === "msg") subs.get(m.sid)?.cb(m.msg);
  };
  port.start();
  // (re)subscribe everything registered before the port arrived / after a core restart
  for (const [sid, s] of subs) post({ t: "sub", sid, topic: s.topic });
});

type Rect = { id: string; x: number; y: number; width: number; height: number };

/**
 * Ponte das contas (páginas sem automação) de um jogo adicionado pelo endereço (veja tabs-host.ts).
 * Canais `bgame:<ação>`, sempre com o id do jogo na frente.
 */
function tabBridge(
  invoke: (action: string, ...args: unknown[]) => Promise<unknown>,
  send: (rects: unknown) => void,
  onState: (cb: (tabs: unknown) => void) => () => void,
) {
  return {
    list: () => invoke("list"),
    onChange: (cb: (tabs: unknown) => void) => onState(cb),
    /** Onde cada página aparece (uma, várias ou nenhuma). */
    sync(rects: Rect | Rect[] | null) {
      send(rects);
    },
    create: (url: string | null, name: string, init?: { muted?: boolean; zoom?: number }) => invoke("create", url, name, init ?? {}),
    remove: (id: string) => invoke("remove", id),
    rename: (id: string, name: string) => invoke("rename", id, name),
    navigate: (id: string, url: string) => invoke("navigate", id, url),
    setHome: (id: string) => invoke("set-home", id),
    back: (id: string) => invoke("back", id),
    forward: (id: string) => invoke("forward", id),
    reload: (id: string) => invoke("reload", id),
    stop: (id: string) => invoke("stop", id),
    home: (id: string) => invoke("home", id),
    setMuted: (id: string, muted: boolean) => invoke("mute", id, muted),
    setAllMuted: (muted: boolean) => invoke("mute-all", muted),
    setZoom: (id: string, factor: number) => invoke("zoom", id, factor),
    setAllZoom: (factor: number) => invoke("zoom-all", factor),
    move: (id: string, to: number) => invoke("move", id, to),
    clearData: (id: string) => invoke("clear-data", id),
    detach: (id: string) => invoke("detach", id),
    redock: (id: string) => invoke("redock", id),
    getDefaultUrl: () => invoke("default-url"),
    setDefaultUrl: (url: string) => invoke("set-default-url", url),
  };
}

/** Contas de um jogo adicionado pelo endereço. */
function gameAccounts(gameId: string) {
  if (typeof gameId !== "string") throw new TypeError("invalid game id");
  return tabBridge(
    (action, ...args) => ipcRenderer.invoke(`bgame:${action}`, gameId, ...args),
    (rects) => ipcRenderer.send("bgame:sync", gameId, rects),
    (cb) => {
      const listener = (_e: unknown, id: unknown, tabs: unknown) => {
        if (id === gameId) cb(tabs);
      };
      ipcRenderer.on("bgame:state", listener);
      return () => ipcRenderer.removeListener("bgame:state", listener);
    },
  );
}

contextBridge.exposeInMainWorld("tavern", {
  desktop: true,
  platform: process.platform,
  privacy: {
    get: () => ipcRenderer.invoke("privacy:get"),
    update: (choices: { analytics: boolean; diagnostics: boolean }) => ipcRenderer.invoke("privacy:update", choices),
    /** Registra um uso da interface; o processo principal descarta o que não está na lista ou sem permissão. */
    track: (event: unknown) => ipcRenderer.send("privacy:track", event),
  },
  /** Atualizações do app (veja updater.ts). */
  updates: {
    get: () => ipcRenderer.invoke("updater:get"),
    check: () => ipcRenderer.invoke("updater:check"),
    /** "Reiniciar e atualizar" (ou abre a página da versão, quando é para baixar manualmente). */
    install: () => ipcRenderer.invoke("updater:install"),
    download: () => ipcRenderer.invoke("updater:download"),
    setPrefs: (patch: { autoCheck?: boolean; beta?: boolean }) => ipcRenderer.invoke("updater:prefs", patch),
    onChange(cb: (state: unknown) => void) {
      const listener = (_e: unknown, state: unknown) => cb(state);
      ipcRenderer.on("updater:state", listener);
      return () => ipcRenderer.removeListener("updater:state", listener);
    },
    /** O menu "Verificar atualizações…" pede para mostrar a parte de atualizações das configurações. */
    onShow(cb: () => void) {
      const listener = () => cb();
      ipcRenderer.on("updater:show", listener);
      return () => ipcRenderer.removeListener("updater:show", listener);
    },
  },
  subscribe(topic: string, cb: Cb) {
    if (typeof topic !== "string" || typeof cb !== "function") {
      throw new TypeError("invalid subscribe arguments");
    }
    const sid = nextSid++;
    subs.set(sid, { topic, cb });
    post({ t: "sub", sid, topic });
    return () => {
      subs.delete(sid);
      post({ t: "unsub", sid });
    };
  },
  /** Idioma do app: a bandeja, o menu do macOS e as janelas do sistema seguem a interface. */
  setLang(lang: string) {
    if (lang === "pt" || lang === "en" || lang === "es") ipcRenderer.send("ui:lang", lang);
  },
  /** Menu nativo (fica por cima das janelas do jogo). Resolve com o id do item escolhido, ou null se fechou. */
  menu(items: unknown[], at?: { x: number; y: number }) {
    return ipcRenderer.invoke("ui:menu", items, at ?? null) as Promise<string | null>;
  },
  deck: {
    sync(slots: Array<{ accountId: string; x: number; y: number; width: number; height: number }>) {
      ipcRenderer.send("deck:sync", slots);
    },
    list() {
      return ipcRenderer.invoke("deck:list");
    },
    onChange(cb: (views: unknown) => void) {
      const listener = (_e: unknown, views: unknown) => cb(views);
      ipcRenderer.on("deck:state", listener);
      return () => ipcRenderer.removeListener("deck:state", listener);
    },
    onFocus(cb: (accountId: string) => void) {
      const listener = (_e: unknown, accountId: unknown) => {
        if (typeof accountId === "string") cb(accountId);
      };
      ipcRenderer.on("deck:focus", listener);
      return () => ipcRenderer.removeListener("deck:focus", listener);
    },
    reload(accountId: string) {
      return ipcRenderer.invoke("deck:reload", accountId);
    },
    setMuted(accountId: string, muted: boolean) {
      return ipcRenderer.invoke("deck:mute", accountId, muted);
    },
    setAllMuted(muted: boolean) {
      return ipcRenderer.invoke("deck:mute-all", muted);
    },
    setZoom(accountId: string | null, factor: number) {
      return ipcRenderer.invoke("deck:zoom", accountId, factor);
    },
    detach(accountId: string) {
      return ipcRenderer.invoke("deck:detach", accountId);
    },
    redock(accountId: string) {
      return ipcRenderer.invoke("deck:redock", accountId);
    },
  },
  /** Jogos adicionados pelo endereço: cada um com até 4 contas lado a lado (sessão própria, sem automação). */
  browserGames: {
    list: () => ipcRenderer.invoke("bgames:list"),
    add: (url: string, name: string) => ipcRenderer.invoke("bgames:add", url, name),
    update: (id: string, patch: { name?: string; url?: string }) => ipcRenderer.invoke("bgames:update", id, patch),
    remove: (id: string) => ipcRenderer.invoke("bgames:remove", id),
    onChange(cb: (games: unknown) => void) {
      const listener = (_e: unknown, games: unknown) => cb(games);
      ipcRenderer.on("bgames:state", listener);
      return () => ipcRenderer.removeListener("bgames:state", listener);
    },
    /** Contas (páginas) de um jogo. */
    accounts: gameAccounts,
  },
  overview: {
    watch(on: boolean) {
      ipcRenderer.send("overview:watch", on);
    },
    onPreviews(cb: (p: unknown) => void) {
      const listener = (_e: unknown, p: unknown) => cb(p);
      ipcRenderer.on("overview:previews", listener);
      return () => ipcRenderer.removeListener("overview:previews", listener);
    },
  },
  resources: {
    get() {
      return ipcRenderer.invoke("resources:get");
    },
    setAccounts(accounts: Array<{ accountId: string; nick: string; mode: "direct" | "browser" }>) {
      ipcRenderer.send("resources:accounts", accounts);
    },
    onChange(cb: (snapshot: unknown) => void) {
      const listener = (_e: unknown, snapshot: unknown) => cb(snapshot);
      ipcRenderer.on("resources:state", listener);
      return () => ipcRenderer.removeListener("resources:state", listener);
    },
  },
});
