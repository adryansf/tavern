/**
 * Browser mode, main-process side:
 * - Ephemeral login windows (`temp:` / `:login-`) open in a standalone BrowserWindow.
 * - Persistent account sessions (`pokeidle:acc1`, ...) run inside embedded `WebContentsView` panes
 *   so up to 4 accounts can sit side-by-side inside the main window's Navegador Deck (and can be
 *   detached into a standalone BrowserWindow and re-docked without losing the live session).
 *
 * A script injected before the page scripts wraps the page's WebSocket to relay game frames, and
 * lets the core send frames through the page's own socket.
 */
import { captureThumbnail } from "./overview-previews.ts";
import { BrowserWindow, WebContentsView, ipcMain, session, type WebContents } from "electron";
import { join } from "node:path";
import type { BrowserSessionOptions } from "@tavern/core";
import { APP_NAME } from "./app-identity.ts";
import { originOf, restrictPermissions } from "./session-policy.ts";

type EvKind = "in" | "out" | "open" | "close" | "input" | "closed";
type Emit = (sid: string, ev: EvKind, args: unknown[]) => void;

const ALLOWED_IPC_EVENTS = new Set<EvKind>(["in", "out", "open", "close", "input"]);

export interface DeckSlotRect {
  accountId: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DeckViewInfo {
  accountId: string;
  profileId: string;
  muted: boolean;
  zoom: number;
  detached: boolean;
  loading: boolean;
  previewDataUrl?: string;
}

export interface BrowserHostOptions {
  getMainWindow?: () => BrowserWindow | null;
  onDeckChange?: (views: DeckViewInfo[]) => void;
  onFocusAccount?: (accountId: string) => void;
}

type Entry =
  | {
      kind: "window";
      win: BrowserWindow;
      opts: BrowserSessionOptions;
      origin: string;
    }
  | {
      kind: "view";
      view: WebContentsView;
      accountId: string;
      popoutWin: BrowserWindow | null;
      muted: boolean;
      zoom: number;
      loading: boolean;
      visible: boolean;
      bounds: { x: number; y: number; width: number; height: number } | null;
      previewDataUrl: string | null;
      previewCapturing: boolean;
      opts: BrowserSessionOptions;
      origin: string;
    };

export function safeJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u2028\u2029<]/g, (ch) =>
    ch === "<" ? "\\u003c" : ch === "\u2028" ? "\\u2028" : "\\u2029",
  );
}

export function hookScript(opts: BrowserSessionOptions): string {
  const ls = opts.localStorage ?? null;
  const origin = new URL(opts.url).origin;
  return `(() => {
  if (window !== window.top || location.origin !== ${safeJson(origin)}) return;
  const MATCH = ${safeJson(opts.wsMatch)};
  const LS = ${safeJson(ls)};
  const matchUrl = (url) => {
    try {
      const u = new URL(String(url), location.href);
      if (!MATCH.includes("/") && !MATCH.includes(":")) {
        const h = u.hostname.toLowerCase(), m = MATCH.toLowerCase();
        return h === m || h.endsWith("." + m);
      }
      return u.href.includes(MATCH);
    } catch {
      return false;
    }
  };
  try {
    if (LS && !sessionStorage.getItem("__tavern_ls")) {
      for (const [k, v] of Object.entries(LS)) localStorage.setItem(k, v);
      sessionStorage.setItem("__tavern_ls", "1");
    }
  } catch (e) {}
  const B = () => window.__tavernBridge;
  const Native = window.WebSocket;
  const nativeSend = Native.prototype.send;
  let gameSocket = null;
  class Hooked extends Native {
    constructor(url, ...rest) {
      super(url, ...rest);
      if (matchUrl(url)) {
        gameSocket = this;
        this.addEventListener("open", () => { if (gameSocket === this) B()?.open(); });
        this.addEventListener("message", (e) => { if (gameSocket === this && typeof e.data === "string") B()?.frameIn(e.data); });
        this.addEventListener("close", (e) => { if (gameSocket === this) B()?.close(e.code, e.reason); });
        this.send = (d) => { if (gameSocket === this && typeof d === "string") B()?.frameOut(d); return nativeSend.call(this, d); };
      }
    }
  }
  window.WebSocket = Hooked;
  window.__tavernSend = (d) => {
    const s = gameSocket;
    if (!s || s.readyState !== 1) return false;
    nativeSend.call(s, d);
    return true;
  };
  window.__tavernBanner = (text, tone) => {
    let el = document.getElementById("__tavern_banner");
    if (!el) {
      el = document.createElement("div");
      el.id = "__tavern_banner";
      el.style.cssText = "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;padding:4px 12px;" +
        "border-radius:0 0 8px 8px;font:600 12px system-ui,sans-serif;color:#fff;pointer-events:none;opacity:.92";
      (document.body || document.documentElement).appendChild(el);
    }
    el.textContent = text;
    el.style.background = tone === "paused" ? "#b45309" : "#15803d";
  };
})();`;
}

function accountIdOf(profileId: string): string {
  const i = profileId.indexOf(":");
  return i >= 0 ? profileId.slice(i + 1) : profileId;
}

const clampZoom = (z: number) => Math.max(0.5, Math.min(1.5, Math.round(z * 100) / 100));

export class BrowserHost {
  entries = new Map<string, Entry>();
  bySender = new Map<number, string>();
  emit: Emit;
  opts: BrowserHostOptions;
  preload: string;
  defaultMuted = true;
  defaultZoom = 1;
  lastSlots = new Map<string, DeckSlotRect>();
  closingAll = false;

  constructor(emit: Emit, opts: BrowserHostOptions = {}) {
    this.emit = emit;
    this.opts = opts;
    this.preload = join(__dirname, "game-preload.cjs");
    ipcMain.on("gw:ev", (e, kind: EvKind, ...args: unknown[]) => {
      if (e.senderFrame && e.senderFrame !== e.sender.mainFrame) return;
      if (!ALLOWED_IPC_EVENTS.has(kind)) return;
      const sid = this.bySender.get(e.sender.id);
      if (!sid) return;
      // A ponte existe em qualquer página carregada na janela; só a página do jogo pode falar com o core.
      const entry = this.entries.get(sid);
      if (!entry || originOf(e.sender.getURL()) !== entry.origin) return;
      this.emit(sid, kind, args);
    });
  }

  private notifyDeck(): void {
    this.opts.onDeckChange?.(this.listDeckViews());
  }

  private findViewByAccount(accountId: string): Extract<Entry, { kind: "view" }> | undefined {
    for (const e of this.entries.values()) {
      if (e.kind === "view" && e.accountId === accountId) return e;
    }
    return undefined;
  }

  private applyCachedSlot(e: Extract<Entry, { kind: "view" }>): void {
    if (e.popoutWin) return;
    const mainWin = this.opts.getMainWindow?.();
    if (!mainWin || mainWin.isDestroyed()) {
      if (e.visible) e.view.setVisible(false);
      e.visible = false;
      return;
    }
    const slot = this.lastSlots.get(e.accountId);
    if (slot && slot.width >= 20 && slot.height >= 20) {
      const next = {
        x: Math.round(slot.x),
        y: Math.round(slot.y),
        width: Math.round(slot.width),
        height: Math.round(slot.height),
      };
      const prev = e.bounds;
      if (!prev || prev.x !== next.x || prev.y !== next.y || prev.width !== next.width || prev.height !== next.height) {
        e.view.setBounds(next);
        e.bounds = next;
      }
      if (!e.visible) {
        e.view.setVisible(true);
        e.visible = true;
      }
    } else {
      if (e.visible) e.view.setVisible(false);
      e.visible = false;
    }
  }

  attachToMainWindow(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    for (const e of this.entries.values()) {
      if (e.kind !== "view" || e.popoutWin || e.view.webContents.isDestroyed()) continue;
      win.contentView.addChildView(e.view);
      this.applyCachedSlot(e);
    }
    this.notifyDeck();
  }

  listDeckViews(): DeckViewInfo[] {
    const out: DeckViewInfo[] = [];
    for (const e of this.entries.values()) {
      if (e.kind !== "view" || e.view.webContents.isDestroyed()) continue;
      out.push({
        accountId: e.accountId,
        profileId: e.opts.profileId,
        muted: e.muted,
        zoom: e.zoom,
        detached: Boolean(e.popoutWin && !e.popoutWin.isDestroyed()),
        loading: e.loading,
        ...(e.previewDataUrl ? { previewDataUrl: e.previewDataUrl } : {}),
      });
    }
    return out;
  }

  /** Renderer PIDs used by account browser views, for process-level resource sampling. */
  listResourceProcesses(): Array<{ accountId: string; pid: number }> {
    const out: Array<{ accountId: string; pid: number }> = [];
    for (const e of this.entries.values()) {
      if (e.kind !== "view" || e.view.webContents.isDestroyed()) continue;
      out.push({ accountId: e.accountId, pid: e.view.webContents.getOSProcessId() });
    }
    return out;
  }

  /** Miniaturas das contas abertas (accountId → data URL), uma por vez. */
  async capturePreviews(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const e of [...this.entries.values()]) {
      if (e.kind !== "view" || e.view.webContents.isDestroyed()) continue;
      const url = await captureThumbnail(e.view.webContents);
      if (url) out[e.accountId] = url;
    }
    return out;
  }

  syncDeck(slots: DeckSlotRect[]): void {
    this.lastSlots.clear();
    for (const s of slots) this.lastSlots.set(s.accountId, s);
    const mainWin = this.opts.getMainWindow?.();
    for (const e of this.entries.values()) {
      if (e.kind !== "view" || e.popoutWin || e.view.webContents.isDestroyed()) continue;
      const slot = this.lastSlots.get(e.accountId);
      if ((!slot || slot.width < 20 || slot.height < 20) && e.visible) {
        this.capturePreview(e);
        continue;
      }
      if (mainWin && !mainWin.isDestroyed()) {
        if (!mainWin.contentView.children.includes(e.view)) {
          mainWin.contentView.addChildView(e.view);
        }
        this.applyCachedSlot(e);
      } else {
        if (e.visible) e.view.setVisible(false);
        e.visible = false;
      }
    }
  }

  private capturePreview(e: Extract<Entry, { kind: "view" }>): void {
    if (e.previewCapturing || e.view.webContents.isDestroyed()) return;
    e.previewCapturing = true;
    void e.view.webContents.capturePage().then((image) => {
      if (image.isEmpty() || e.view.webContents.isDestroyed()) return;
      const resized = image.getSize().width > 960 ? image.resize({ width: 960 }) : image;
      e.previewDataUrl = `data:image/jpeg;base64,${resized.toJPEG(65).toString("base64")}`;
    }).catch(() => {}).finally(() => {
      e.previewCapturing = false;
      if (!e.view.webContents.isDestroyed()) this.applyCachedSlot(e);
      this.notifyDeck();
    });
  }

  reloadAccount(accountId: string): void {
    const e = this.findViewByAccount(accountId);
    if (e && !e.view.webContents.isDestroyed()) e.view.webContents.reload();
  }

  setMuted(accountId: string, muted: boolean): void {
    const e = this.findViewByAccount(accountId);
    if (!e || e.view.webContents.isDestroyed()) return;
    e.muted = muted;
    e.view.webContents.setAudioMuted(muted);
    this.notifyDeck();
  }

  setAllMuted(muted: boolean): void {
    this.defaultMuted = muted;
    for (const e of this.entries.values()) {
      if (e.kind !== "view" || e.view.webContents.isDestroyed()) continue;
      e.muted = muted;
      e.view.webContents.setAudioMuted(muted);
    }
    this.notifyDeck();
  }

  setZoom(accountId: string | null, factor: number): void {
    const z = clampZoom(factor);
    if (accountId === null) {
      this.defaultZoom = z;
      for (const e of this.entries.values()) {
        if (e.kind !== "view" || e.view.webContents.isDestroyed()) continue;
        e.zoom = z;
        e.view.webContents.setZoomFactor(z);
      }
      this.notifyDeck();
      return;
    }
    const e = this.findViewByAccount(accountId);
    if (!e || e.view.webContents.isDestroyed()) return;
    e.zoom = z;
    e.view.webContents.setZoomFactor(z);
    this.notifyDeck();
  }

  detachAccount(accountId: string): void {
    const e = this.findViewByAccount(accountId);
    if (!e || e.popoutWin || e.view.webContents.isDestroyed()) return;
    const mainWin = this.opts.getMainWindow?.();
    if (mainWin && !mainWin.isDestroyed()) {
      try {
        mainWin.contentView.removeChildView(e.view);
      } catch {
        /* ignore */
      }
    }
    const popoutWin = new BrowserWindow({
      width: 1200,
      height: 780,
      show: true,
      backgroundColor: "#11131a",
      title: `${e.opts.title ?? accountId} — ${APP_NAME}`,
      autoHideMenuBar: true,
    });
    e.popoutWin = popoutWin;
    e.view.setBorderRadius(0);
    e.bounds = null;
    e.view.setVisible(true);
      e.visible = true;
    popoutWin.contentView.addChildView(e.view);
    const fit = () => {
      if (popoutWin.isDestroyed() || e.view.webContents.isDestroyed()) return;
      const [w, h] = popoutWin.getContentSize();
      e.view.setBounds({ x: 0, y: 0, width: Math.max(1, w), height: Math.max(1, h) });
    };
    fit();
    popoutWin.on("resize", fit);
    popoutWin.on("close", () => {
      if (!popoutWin.isDestroyed()) {
        try {
          popoutWin.contentView.removeChildView(e.view);
        } catch {
          /* ignore */
        }
      }
      e.popoutWin = null;
      e.bounds = null;
      if (!this.closingAll && !e.view.webContents.isDestroyed()) {
        e.view.setBorderRadius(8);
        const curMain = this.opts.getMainWindow?.();
        if (curMain && !curMain.isDestroyed()) {
          curMain.contentView.addChildView(e.view);
        }
        this.applyCachedSlot(e);
        this.notifyDeck();
      }
    });
    this.notifyDeck();
  }

  redockAccount(accountId: string): void {
    const e = this.findViewByAccount(accountId);
    if (!e || !e.popoutWin) return;
    const popout = e.popoutWin;
    e.popoutWin = null;
    if (!popout.isDestroyed()) {
      try {
        popout.contentView.removeChildView(e.view);
      } catch {
        /* ignore */
      }
      popout.destroy();
    }
    if (!e.view.webContents.isDestroyed()) {
      e.view.setBorderRadius(8);
      const mainWin = this.opts.getMainWindow?.();
      if (mainWin && !mainWin.isDestroyed()) {
        mainWin.contentView.addChildView(e.view);
      }
      this.applyCachedSlot(e);
    }
    this.notifyDeck();
  }

  private async attachAndLoad(wc: WebContents, opts: BrowserSessionOptions): Promise<void> {
    // Electron 45 / Chromium 146 spawns the renderer on first loadURL; attaching CDP before
    // that deadlocks Page.enable indefinitely on both BrowserWindow and WebContentsView.
    await wc.loadURL("data:text/html,<!doctype html>");
    wc.on("will-navigate", (e, target) => {
      try {
        const proto = new URL(target).protocol;
        if (proto !== "https:" && proto !== "http:") e.preventDefault();
      } catch {
        e.preventDefault();
      }
    });
    wc.debugger.attach("1.3");
    await wc.debugger.sendCommand("Page.enable");
    await wc.debugger.sendCommand("Page.addScriptToEvaluateOnNewDocument", { source: hookScript(opts) });
    await wc.loadURL(opts.url);
  }

  async open(sid: string, opts: BrowserSessionOptions): Promise<void> {
    const parsedUrl = new URL(opts.url);
    if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
      throw new Error(`disallowed browser url scheme: ${parsedUrl.protocol}`);
    }
    await this.close(sid);
    // "temp:" / login profiles live only in memory; account profiles persist per account.
    const ephemeral = opts.profileId.startsWith("temp:") || opts.profileId.includes(":login-");
    const partition = ephemeral ? opts.profileId : `persist:${opts.profileId}`;
    const ses = session.fromPartition(partition);
    restrictPermissions(ses);

    if (ephemeral) {
      const win = new BrowserWindow({
        width: 1280,
        height: 800,
        show: opts.show !== false,
        backgroundColor: "#11131a",
        title: opts.title ?? APP_NAME,
        autoHideMenuBar: true,
        webPreferences: { session: ses, preload: this.preload, contextIsolation: true, sandbox: true, nodeIntegration: false },
      });
      const wc = win.webContents;
      this.entries.set(sid, { kind: "window", win, opts, origin: parsedUrl.origin });
      this.bySender.set(wc.id, sid);
      win.on("page-title-updated", (e) => e.preventDefault());
      win.on("closed", () => {
        this.bySender.delete(wc.id);
        const cur = this.entries.get(sid);
        if (cur?.kind === "window" && cur.win === win) {
          this.entries.delete(sid);
          this.emit(sid, "closed", []);
        }
      });
      wc.setWindowOpenHandler(() => ({ action: "deny" }));

      try {
        await this.attachAndLoad(wc, opts);
      } catch (e) {
        this.entries.delete(sid);
        this.bySender.delete(wc.id);
        if (!win.isDestroyed()) win.destroy();
        throw e;
      }
      return;
    }

    const accountId = accountIdOf(opts.profileId);
    for (const [oldSid, existing] of [...this.entries.entries()]) {
      if (existing.kind === "view" && existing.accountId === accountId) {
        await this.close(oldSid);
      }
    }
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        preload: this.preload,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    view.setBackgroundColor("#11131a");
    view.setBorderRadius(8);
    view.setVisible(false);

    const wc = view.webContents;
    wc.setAudioMuted(this.defaultMuted);
    wc.setZoomFactor(this.defaultZoom);

    const entry: Extract<Entry, { kind: "view" }> = {
      kind: "view",
      view,
      accountId,
      popoutWin: null,
      muted: this.defaultMuted,
      zoom: this.defaultZoom,
      loading: true,
      visible: false,
      bounds: null,
      previewDataUrl: null,
      previewCapturing: false,
      opts,
      origin: parsedUrl.origin,
    };
    this.entries.set(sid, entry);
    this.bySender.set(wc.id, sid);

    wc.on("did-start-loading", () => {
      entry.loading = true;
      this.notifyDeck();
    });
    wc.on("did-stop-loading", () => {
      entry.loading = false;
      this.notifyDeck();
    });
    wc.on("did-finish-load", () => {
      if (wc.isDestroyed()) return;
      wc.setAudioMuted(entry.muted);
      wc.setZoomFactor(entry.zoom);
    });
    wc.on("destroyed", () => {
      this.bySender.delete(wc.id);
      const cur = this.entries.get(sid);
      if (cur?.kind === "view" && cur.view === view) {
        this.entries.delete(sid);
        const mw = this.opts.getMainWindow?.();
        if (mw && !mw.isDestroyed()) {
          try {
            mw.contentView.removeChildView(view);
          } catch {
            /* ignore */
          }
        }
        this.emit(sid, "closed", []);
        this.notifyDeck();
      }
    });
    wc.setWindowOpenHandler(() => ({ action: "deny" }));

    const mainWin = this.opts.getMainWindow?.();
    if (mainWin && !mainWin.isDestroyed()) {
      mainWin.contentView.addChildView(view);
      this.applyCachedSlot(entry);
    }
    this.notifyDeck();

    try {
      await this.attachAndLoad(wc, opts);
    } catch (e) {
      this.entries.delete(sid);
      this.bySender.delete(wc.id);
      const curMain = this.opts.getMainWindow?.();
      if (curMain && !curMain.isDestroyed()) {
        try {
          curMain.contentView.removeChildView(view);
        } catch {
          /* ignore */
        }
      }
      if (!wc.isDestroyed()) wc.close();
      this.notifyDeck();
      throw e;
    }
  }

  wc(sid: string): WebContents {
    const e = this.entries.get(sid);
    if (!e) throw new Error("browser session not found");
    if (e.kind === "window") {
      if (e.win.isDestroyed()) throw new Error("browser session not found");
      return e.win.webContents;
    }
    if (e.view.webContents.isDestroyed()) throw new Error("browser session not found");
    return e.view.webContents;
  }

  /** WebContents da sessão, só se a página atual ainda for a do jogo (senão null). */
  private gameWc(sid: string): WebContents | null {
    const e = this.entries.get(sid);
    if (!e) return null;
    const webContents = e.kind === "window" ? (e.win.isDestroyed() ? null : e.win.webContents) : (e.view.webContents.isDestroyed() ? null : e.view.webContents);
    if (!webContents || originOf(webContents.getURL()) !== e.origin) return null;
    return webContents;
  }

  async send(sid: string, data: string): Promise<void> {
    this.wc(sid); // "browser session not found" se ela não existe mais
    const webContents = this.gameWc(sid);
    // A página saiu do site do jogo: não entrega frames (nem chama funções) de outro site.
    if (!webContents) throw new Error("game socket not open in the page");
    const ok = await webContents.executeJavaScript(`window.__tavernSend(${safeJson(data)})`, true);
    if (!ok) throw new Error("game socket not open in the page");
  }

  async readLocalStorage(sid: string, key: string): Promise<string | null> {
    this.wc(sid);
    const webContents = this.gameWc(sid);
    if (!webContents) return null;
    return webContents.executeJavaScript(`localStorage.getItem(${safeJson(key)})`, true);
  }

  setBanner(sid: string, text: string, tone: string): void {
    const webContents = this.gameWc(sid);
    if (!webContents) return;
    void webContents
      .executeJavaScript(`window.__tavernBanner && window.__tavernBanner(${safeJson(text)}, ${safeJson(tone)})`, true)
      .catch(() => {});
  }

  show(sid: string): void {
    const e = this.entries.get(sid);
    if (!e) return;
    if (e.kind === "window") {
      if (!e.win.isDestroyed()) {
        e.win.show();
        e.win.focus();
      }
      return;
    }
    if (e.popoutWin && !e.popoutWin.isDestroyed()) {
      e.popoutWin.show();
      e.popoutWin.focus();
      return;
    }
    this.opts.onFocusAccount?.(e.accountId);
  }

  hide(sid: string): void {
    const e = this.entries.get(sid);
    if (!e) return;
    if (e.kind === "window") {
      if (!e.win.isDestroyed()) e.win.hide();
      return;
    }
    if (!e.popoutWin && !e.view.webContents.isDestroyed()) {
      if (e.visible) e.view.setVisible(false);
      e.visible = false;
    }
  }

  async close(sid: string): Promise<void> {
    const e = this.entries.get(sid);
    if (!e) return;
    this.entries.delete(sid);
    if (e.kind === "window") {
      if (!e.win.isDestroyed()) {
        const wcId = e.win.webContents.id;
        this.bySender.delete(wcId);
        e.win.destroy();
      }
      return;
    }
    const wc = e.view.webContents;
    this.bySender.delete(wc.id);
    if (e.popoutWin && !e.popoutWin.isDestroyed()) {
      try {
        e.popoutWin.contentView.removeChildView(e.view);
      } catch {
        /* ignore */
      }
      e.popoutWin.destroy();
    }
    e.popoutWin = null;
    const mainWin = this.opts.getMainWindow?.();
    if (mainWin && !mainWin.isDestroyed()) {
      try {
        mainWin.contentView.removeChildView(e.view);
      } catch {
        /* ignore */
      }
    }
    if (!wc.isDestroyed()) wc.close();
    this.notifyDeck();
  }

  closeAll(): void {
    this.closingAll = true;
    try {
      for (const sid of [...this.entries.keys()]) void this.close(sid);
    } finally {
      this.closingAll = false;
    }
  }
}
