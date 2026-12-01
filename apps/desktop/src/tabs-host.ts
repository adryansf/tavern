/**
 * Páginas de navegador SEM automação, cada uma com a sua própria sessão (cookies, localStorage...) numa
 * partição `persist:<grupo>:<id>`. Diferente do BrowserHost do PokéIdle, aqui não há preload, nem CDP, nem
 * script injetado na página: é só o site, embutido na janela principal (`WebContentsView`).
 *
 * Usado pelos jogos adicionados pelo endereço (partição `game-<id>`, veja browser-games.ts): até 4 contas do mesmo
 * jogo lado a lado, no layout do Navegador do PokéIdle.
 *
 * A lista (nome, URL, som, zoom) e a URL padrão do grupo ficam num JSON em userData.
 */
import { captureThumbnail } from "./overview-previews.ts";
import { BrowserWindow, WebContentsView, session, type NativeImage, type WebContents } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { tx } from "./i18n.ts";
import { restrictPermissions } from "./session-policy.ts";

export interface OtherTabInfo {
  id: string;
  /** Nome dado pela pessoa (vazio = usa o título da página). */
  name: string;
  /** URL inicial salva. */
  homeUrl: string;
  url: string;
  pageTitle: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  muted: boolean;
  audible: boolean;
  zoom: number;
  /** Aberta numa janela própria do sistema (fora do painel). */
  detached: boolean;
  /** Último retrato da página, tirado ao escondê-la: a UI mostra no lugar enquanto um menu/modal está por cima. */
  previewDataUrl?: string;
  /** Processo da página caiu ou a carga principal falhou (null = sem problema). */
  problem: "crashed" | "load-failed" | null;
}

export interface OtherRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SavedTab {
  id: string;
  name: string;
  url: string;
  muted?: boolean;
  zoom?: number;
}

interface Tab {
  id: string;
  name: string;
  homeUrl: string;
  muted: boolean;
  zoom: number;
  view: WebContentsView | null;
  visible: boolean;
  bounds: { x: number; y: number; width: number; height: number } | null;
  popout: BrowserWindow | null;
  preview: string | null;
  /** Tirando o retrato: a view continua visível até ele chegar à UI. */
  capturing: boolean;
  problem: "crashed" | "load-failed" | null;
}

/** Tempo para a UI pintar o retrato antes de a view nativa sumir (sem isso o painel pisca vazio). */
const SNAPSHOT_PAINT_MS = 50;
const SNAPSHOT_MAX_WIDTH = 1280;

export interface TabsHostOptions {
  file: string;
  getMainWindow: () => BrowserWindow | null;
  onChange: (tabs: OtherTabInfo[]) => void;
  /** Prefixo da partição de sessão: `persist:<partition>:<id>`. */
  partition: string;
  /** Máximo de páginas no grupo. Padrão 24. */
  maxTabs?: number;
  /** Título das janelas destacadas. */
  title?: string;
  /** A página informou os ícones dela (favicons), com a sessão da página para buscá-los. */
  onFavicon?: (tabId: string, urls: string[], ses: Electron.Session) => void;
}

const DEFAULT_MAX_TABS = 24;
const ID_RE = /^[a-z0-9-]{1,64}$/;

/** Aceita "exemplo.com" e completa com https://. Só http(s). */
export function normalizeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.trim();
  if (!s || s.length > 2048) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (!u.hostname) return null;
    return u.toString();
  } catch {
    return null;
  }
}

const isWebUrl = (url: string) => {
  try {
    const p = new URL(url).protocol;
    return p === "https:" || p === "http:";
  } catch {
    return false;
  }
};

/**
 * O user agent fica o original do Electron (com "Electron/x"), de propósito. Disfarçá-lo de Chrome comum faz o
 * Cloudflare Turnstile reprovar ("Falha na verificação"): a página diz ser Chrome mas não tem o que o Chrome tem
 * (ex.: `window.chrome` vazio), e essa inconsistência pesa mais do que se declarar Electron. Testado no lolidle.com.
 */
const preparedSessions = new WeakSet<Electron.Session>();
function prepareSession(ses: Electron.Session): void {
  if (preparedSessions.has(ses)) return;
  preparedSessions.add(ses);
  restrictPermissions(ses);
}

/**
 * Pop-ups de uma página (e os pop-ups deles, em qualquer profundidade): só http(s), na mesma sessão, com sandbox.
 */
function guardPopups(wc: WebContents): void {
  wc.setWindowOpenHandler(({ url }) => {
    if (!isWebUrl(url)) return { action: "deny" };
    return {
      action: "allow",
      overrideBrowserWindowOptions: {
        width: 900,
        height: 720,
        autoHideMenuBar: true,
        backgroundColor: "#ffffff",
        webPreferences: { session: wc.session, contextIsolation: true, sandbox: true, nodeIntegration: false },
      },
    };
  });
  wc.on("did-create-window", (child) => {
    child.webContents.on("will-navigate", (e, target) => {
      if (!isWebUrl(target)) e.preventDefault();
    });
    child.webContents.on("will-redirect", (e, target) => {
      if (!isWebUrl(target)) e.preventDefault();
    });
    guardPopups(child.webContents);
  });
}

const clampZoom = (z: number) => Math.max(0.25, Math.min(3, Math.round(z * 100) / 100));
const cleanName = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, 60) : "");

export class TabsHost {
  tabs: Tab[] = [];
  opts: TabsHostOptions;
  /** Onde cada página aparece agora (id → retângulo), conforme a UI pediu. */
  rects = new Map<string, OtherRect>();
  /** URL usada para criar páginas novas sem URL (ex.: o endereço do jogo). */
  defaultUrl: string | null = null;
  closingAll = false;
  private notifyTimer: NodeJS.Timeout | null = null;

  constructor(opts: TabsHostOptions) {
    this.opts = opts;
  }

  get maxTabs(): number {
    return this.opts.maxTabs ?? DEFAULT_MAX_TABS;
  }

  private partitionOf(id: string): string {
    return `persist:${this.opts.partition}:${id}`;
  }

  // ------------------------------------------------------------ persistência
  load(): void {
    if (!existsSync(this.opts.file)) return;
    try {
      const raw = JSON.parse(readFileSync(this.opts.file, "utf8")) as { tabs?: unknown; defaultUrl?: unknown };
      this.defaultUrl = normalizeUrl(raw.defaultUrl);
      if (!Array.isArray(raw.tabs)) return;
      for (const t of raw.tabs.slice(0, this.maxTabs) as SavedTab[]) {
        const url = normalizeUrl(t?.url);
        if (!t || typeof t.id !== "string" || !ID_RE.test(t.id) || !url) continue;
        if (this.tabs.some((x) => x.id === t.id)) continue;
        this.tabs.push({
          id: t.id,
          name: cleanName(t.name),
          homeUrl: url,
          muted: Boolean(t.muted),
          zoom: typeof t.zoom === "number" && Number.isFinite(t.zoom) ? clampZoom(t.zoom) : 1,
          view: null,
          visible: false,
          bounds: null,
          popout: null,
          preview: null,
          capturing: false,
          problem: null,
        });
      }
    } catch (e) {
      console.error("tabs: could not read saved pages", e);
    }
  }

  private save(): void {
    const data = {
      ...(this.defaultUrl ? { defaultUrl: this.defaultUrl } : {}),
      tabs: this.tabs.map((t): SavedTab => ({ id: t.id, name: t.name, url: t.homeUrl, muted: t.muted, zoom: t.zoom })),
    };
    try {
      mkdirSync(dirname(this.opts.file), { recursive: true });
      const tmp = `${this.opts.file}.${randomUUID()}.tmp`;
      writeFileSync(tmp, JSON.stringify(data, null, 2));
      renameSync(tmp, this.opts.file);
    } catch (e) {
      console.error("tabs: could not save pages", e);
    }
  }

  // ------------------------------------------------------------ estado para a UI
  private info(t: Tab): OtherTabInfo {
    const wc = t.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
    return {
      id: t.id,
      name: t.name,
      homeUrl: t.homeUrl,
      url: wc?.getURL() || t.homeUrl,
      pageTitle: wc?.getTitle?.() ?? "",
      loading: wc?.isLoading?.() ?? false,
      canGoBack: wc?.navigationHistory?.canGoBack?.() ?? false,
      canGoForward: wc?.navigationHistory?.canGoForward?.() ?? false,
      muted: t.muted,
      audible: wc?.isCurrentlyAudible?.() ?? false,
      zoom: t.zoom,
      detached: Boolean(t.popout && !t.popout.isDestroyed()),
      problem: t.problem,
      ...(t.preview ? { previewDataUrl: t.preview } : {}),
    };
  }

  list(): OtherTabInfo[] {
    return this.tabs.map((t) => this.info(t));
  }

  private notify(): void {
    if (this.notifyTimer) return;
    this.notifyTimer = setTimeout(() => {
      this.notifyTimer = null;
      this.opts.onChange(this.list());
    }, 50);
  }

  private find(id: unknown): Tab | undefined {
    return typeof id === "string" ? this.tabs.find((t) => t.id === id) : undefined;
  }

  // ------------------------------------------------------------ views
  private ensureView(t: Tab): WebContentsView {
    if (t.view && !t.view.webContents.isDestroyed()) return t.view;
    const ses = session.fromPartition(this.partitionOf(t.id));
    prepareSession(ses);
    const view = new WebContentsView({
      webPreferences: {
        session: ses,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        // Jogos idle precisam continuar rodando com a aba em segundo plano.
        backgroundThrottling: false,
      },
    });
    view.setBackgroundColor("#ffffff");
    view.setBorderRadius(8);
    view.setVisible(false);
    t.view = view;
    t.visible = false;
    t.bounds = null;
    const wc = view.webContents;
    wc.setAudioMuted(t.muted);
    this.wire(t, wc);
    const win = this.opts.getMainWindow();
    if (win && !win.isDestroyed()) win.contentView.addChildView(view);
    void wc.loadURL(t.homeUrl).catch(() => {});
    return view;
  }

  private wire(t: Tab, wc: WebContents): void {
    const changed = () => this.notify();
    for (const ev of ["did-start-loading", "did-stop-loading", "page-title-updated", "did-navigate", "did-navigate-in-page", "audio-state-changed"] as const) {
      wc.on(ev as never, changed);
    }
    wc.on("page-favicon-updated", (_e, favicons) => {
      if (!wc.isDestroyed()) this.opts.onFavicon?.(t.id, favicons.filter(isWebUrl), wc.session);
    });
    wc.on("render-process-gone", () => {
      t.problem = "crashed";
      this.notify();
    });
    // O Electron dispara did-finish-load logo após did-fail-load (para a página de erro): só limpa o problema
    // se a navegação atual não falhou.
    let failedSinceNav = false;
    wc.on("did-start-navigation", (details: { isMainFrame: boolean; isSameDocument: boolean }) => {
      if (details.isMainFrame && !details.isSameDocument) failedSinceNav = false;
    });
    wc.on("did-fail-load", (_e, errorCode, _desc, _url, isMainFrame) => {
      if (errorCode === -3 || !isMainFrame) return;
      failedSinceNav = true;
      t.problem = "load-failed";
      this.notify();
    });
    wc.on("did-finish-load", () => {
      if (t.problem && !failedSinceNav) {
        t.problem = null;
        this.notify();
      }
      if (wc.isDestroyed()) return;
      wc.setZoomFactor(t.zoom);
      wc.setAudioMuted(t.muted);
    });
    wc.on("will-navigate", (e, target) => {
      if (!isWebUrl(target)) e.preventDefault();
    });
    wc.on("will-redirect", (e, target) => {
      if (!isWebUrl(target)) e.preventDefault();
    });
    // Pop-ups (login com Google/Discord etc.) abrem numa janela própria, na MESMA sessão da aba.
    guardPopups(wc);
    wc.on("destroyed", () => {
      if (t.view?.webContents === wc) {
        this.closePopout(t);
        const win = this.opts.getMainWindow();
        if (win && !win.isDestroyed()) {
          try {
            win.contentView.removeChildView(t.view);
          } catch {
            /* ignore */
          }
        }
        t.view = null;
        t.visible = false;
        t.bounds = null;
        this.notify();
      }
    });
  }

  private destroyView(t: Tab): void {
    this.closePopout(t);
    const view = t.view;
    t.view = null;
    t.visible = false;
    t.bounds = null;
    if (!view) return;
    const win = this.opts.getMainWindow();
    if (win && !win.isDestroyed()) {
      try {
        win.contentView.removeChildView(view);
      } catch {
        /* ignore */
      }
    }
    if (!view.webContents.isDestroyed()) view.webContents.close();
  }

  /** Cria as views das abas salvas para os jogos continuarem rodando mesmo fora da tela. */
  start(): void {
    for (const t of this.tabs) this.ensureView(t);
    this.notify();
  }

  attachToMainWindow(win: BrowserWindow): void {
    if (win.isDestroyed()) return;
    for (const t of this.tabs) {
      if (!t.view || t.popout || t.view.webContents.isDestroyed()) continue;
      win.contentView.addChildView(t.view);
    }
    this.apply();
  }

  /**
   * Posiciona as páginas nos retângulos pedidos pela UI (uma ou várias); as que ficaram de fora são escondidas.
   * `null` ou `[]` esconde todas (ex.: um modal da interface abriu por cima).
   */
  sync(rects: OtherRect | OtherRect[] | null): void {
    this.rects.clear();
    for (const r of rects === null ? [] : Array.isArray(rects) ? rects : [rects]) this.rects.set(r.id, r);
    this.apply();
  }

  private shouldShow(t: Tab): boolean {
    const win = this.opts.getMainWindow();
    const rect = this.rects.get(t.id);
    return Boolean(win && !win.isDestroyed() && rect && rect.width >= 20 && rect.height >= 20);
  }

  private apply(): void {
    const win = this.opts.getMainWindow();
    for (const t of this.tabs) {
      if (!t.view || t.popout || t.view.webContents.isDestroyed()) continue;
      const rect = this.rects.get(t.id);
      if (this.shouldShow(t) && rect) {
        if (!win!.contentView.children.includes(t.view)) win!.contentView.addChildView(t.view);
        const next = { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
        const prev = t.bounds;
        if (!prev || prev.x !== next.x || prev.y !== next.y || prev.width !== next.width || prev.height !== next.height) {
          t.view.setBounds(next);
          t.bounds = next;
        }
        if (!t.visible) {
          t.view.setVisible(true);
          t.visible = true;
        }
      } else if (t.visible) {
        this.hideWithSnapshot(t);
      }
    }
  }

  /**
   * A view nativa fica sempre por cima do HTML, então um menu/modal da UI só aparece se ela sumir. Para o painel não
   * ficar vazio, tira um retrato da página, entrega à UI e só então esconde a view.
   */
  private hideWithSnapshot(t: Tab): void {
    const view = t.view;
    if (!view || t.capturing) return;
    const hide = () => {
      if (t.view !== view || view.webContents.isDestroyed() || t.popout || this.shouldShow(t)) return;
      view.setVisible(false);
      t.visible = false;
    };
    if (this.closingAll) return hide();
    t.capturing = true;
    Promise.resolve()
      .then(() => view.webContents.capturePage())
      .then((image: NativeImage) => {
        if (image.isEmpty() || view.webContents.isDestroyed()) return;
        const shot = image.getSize().width > SNAPSHOT_MAX_WIDTH ? image.resize({ width: SNAPSHOT_MAX_WIDTH }) : image;
        t.preview = `data:image/jpeg;base64,${shot.toJPEG(70).toString("base64")}`;
        this.opts.onChange(this.list());
      })
      .catch(() => {})
      .finally(() => {
        setTimeout(() => {
          t.capturing = false;
          hide();
        }, SNAPSHOT_PAINT_MS);
      });
  }

  // ------------------------------------------------------------ ações
  /** Cria uma página. Sem URL, usa a URL padrão do grupo. `muted`/`zoom` iniciais são opcionais. */
  create(rawUrl: unknown, rawName: unknown, init: { muted?: unknown; zoom?: unknown } = {}): OtherTabInfo {
    if (this.tabs.length >= this.maxTabs) throw new Error(`limite de ${this.maxTabs}`);
    const url = rawUrl === undefined || rawUrl === null || rawUrl === "" ? this.defaultUrl : normalizeUrl(rawUrl);
    if (!url) throw new Error("URL inválida");
    const zoom = typeof init.zoom === "number" && Number.isFinite(init.zoom) ? clampZoom(init.zoom) : 1;
    const t: Tab = { id: randomUUID(), name: cleanName(rawName), homeUrl: url, muted: Boolean(init.muted), zoom, view: null, visible: false, bounds: null, popout: null, preview: null, capturing: false, problem: null };
    this.tabs.push(t);
    this.save();
    this.ensureView(t);
    this.notify();
    return this.info(t);
  }

  async remove(id: unknown): Promise<void> {
    const t = this.find(id);
    if (!t) return;
    this.tabs = this.tabs.filter((x) => x !== t);
    this.destroyView(t);
    this.save();
    this.notify();
    // A sessão é só desta aba: apaga cookies e dados do site junto.
    try {
      await session.fromPartition(this.partitionOf(t.id)).clearStorageData();
    } catch {
      /* ignore */
    }
  }

  rename(id: unknown, name: unknown): void {
    const t = this.find(id);
    if (!t) return;
    t.name = cleanName(name);
    this.save();
    this.notify();
  }

  /** Navega a aba. Com `setHome`, a nova URL vira a inicial salva. */
  navigate(id: unknown, rawUrl: unknown, setHome = false): void {
    const t = this.find(id);
    const url = normalizeUrl(rawUrl);
    if (!t || !url) throw new Error("URL inválida");
    if (setHome) {
      t.homeUrl = url;
      this.save();
    }
    const view = this.ensureView(t);
    void view.webContents.loadURL(url).catch(() => {});
    this.notify();
  }

  setHomeToCurrent(id: unknown): void {
    const t = this.find(id);
    const cur = t?.view && !t.view.webContents.isDestroyed() ? normalizeUrl(t.view.webContents.getURL()) : null;
    if (!t || !cur) return;
    t.homeUrl = cur;
    this.save();
    this.notify();
  }

  back(id: unknown): void {
    const wc = this.liveWc(id);
    if (wc?.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  }

  forward(id: unknown): void {
    const wc = this.liveWc(id);
    if (wc?.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  }

  reload(id: unknown): void {
    const t = this.find(id);
    if (!t) return;
    t.problem = null;
    this.notify();
    const wc = this.liveWc(id);
    if (wc) wc.reload();
    else this.ensureView(t);
  }

  stop(id: unknown): void {
    this.liveWc(id)?.stop();
  }

  home(id: unknown): void {
    const t = this.find(id);
    if (t) this.navigate(t.id, t.homeUrl);
  }

  setMuted(id: unknown, muted: unknown): void {
    const t = this.find(id);
    if (!t) return;
    t.muted = Boolean(muted);
    this.liveWc(id)?.setAudioMuted(t.muted);
    this.save();
    this.notify();
  }

  setZoom(id: unknown, factor: unknown): void {
    const t = this.find(id);
    if (!t || typeof factor !== "number" || !Number.isFinite(factor)) return;
    t.zoom = clampZoom(factor);
    this.liveWc(id)?.setZoomFactor(t.zoom);
    this.save();
    this.notify();
  }

  move(id: unknown, toIndex: unknown): void {
    const t = this.find(id);
    if (!t || typeof toIndex !== "number" || !Number.isInteger(toIndex)) return;
    const from = this.tabs.indexOf(t);
    const to = Math.max(0, Math.min(this.tabs.length - 1, toIndex));
    if (from === to) return;
    this.tabs.splice(from, 1);
    this.tabs.splice(to, 0, t);
    this.save();
    this.notify();
  }

  /** Sai da conta: apaga cookies/armazenamento desta aba e recarrega a URL inicial. */
  async clearData(id: unknown): Promise<void> {
    const t = this.find(id);
    if (!t) return;
    await session.fromPartition(this.partitionOf(t.id)).clearStorageData();
    this.navigate(t.id, t.homeUrl);
  }

  /** URL padrão do grupo. Páginas que ainda usavam a URL padrão antiga passam a usar a nova. */
  setDefaultUrl(raw: unknown): string {
    const url = normalizeUrl(raw);
    if (!url) throw new Error("URL inválida");
    const old = this.defaultUrl;
    this.defaultUrl = url;
    for (const t of this.tabs) {
      if (old && t.homeUrl === old) {
        t.homeUrl = url;
        void this.liveWc(t.id)?.loadURL(url).catch(() => {});
      }
    }
    this.save();
    this.notify();
    return url;
  }

  setAllMuted(muted: unknown): void {
    for (const t of this.tabs) {
      t.muted = Boolean(muted);
      this.liveWc(t.id)?.setAudioMuted(t.muted);
    }
    this.save();
    this.notify();
  }

  setAllZoom(factor: unknown): void {
    if (typeof factor !== "number" || !Number.isFinite(factor)) return;
    for (const t of this.tabs) {
      t.zoom = clampZoom(factor);
      this.liveWc(t.id)?.setZoomFactor(t.zoom);
    }
    this.save();
    this.notify();
  }

  // ------------------------------------------------------------ janela própria
  /** Tira a página do painel e abre numa janela do sistema (ex.: para outro monitor), sem perder a sessão. */
  detach(id: unknown): void {
    const t = this.find(id);
    if (!t || t.popout) return;
    const view = this.ensureView(t);
    const win = this.opts.getMainWindow();
    if (win && !win.isDestroyed()) {
      try {
        win.contentView.removeChildView(view);
      } catch {
        /* ignore */
      }
    }
    const popout = new BrowserWindow({
      width: 1200,
      height: 780,
      show: true,
      backgroundColor: "#110f0d",
      title: `${t.name || view.webContents.getTitle() || tx({ pt: "Jogo", en: "Game", es: "Juego" })} — ${this.opts.title ?? "Tavern"}`,
      autoHideMenuBar: true,
    });
    t.popout = popout;
    t.bounds = null;
    view.setBorderRadius(0);
    view.setVisible(true);
    t.visible = true;
    popout.contentView.addChildView(view);
    const fit = () => {
      if (popout.isDestroyed() || view.webContents.isDestroyed()) return;
      const [w, h] = popout.getContentSize();
      view.setBounds({ x: 0, y: 0, width: Math.max(1, w), height: Math.max(1, h) });
    };
    fit();
    popout.on("resize", fit);
    // Fechar a janela devolve a página ao painel (a sessão continua viva).
    popout.on("close", () => {
      if (t.popout === popout) this.dock(t, true);
    });
    this.notify();
  }

  /** Devolve a página destacada ao painel. */
  redock(id: unknown): void {
    const t = this.find(id);
    if (t?.popout) this.dock(t);
  }

  /** `closing`: a própria janela está fechando (não destruir de novo, só soltar a página dela). */
  private dock(t: Tab, closing = false): void {
    const popout = t.popout;
    t.popout = null;
    t.bounds = null;
    t.visible = false;
    const view = t.view;
    if (popout && !popout.isDestroyed()) {
      if (view) {
        try {
          popout.contentView.removeChildView(view);
        } catch {
          /* ignore */
        }
      }
      if (!closing) popout.destroy();
    }
    if (this.closingAll || !view || view.webContents.isDestroyed()) return;
    view.setBorderRadius(8);
    view.setVisible(false);
    const win = this.opts.getMainWindow();
    if (win && !win.isDestroyed()) win.contentView.addChildView(view);
    this.apply();
    this.notify();
  }

  private closePopout(t: Tab): void {
    const popout = t.popout;
    t.popout = null;
    if (popout && !popout.isDestroyed()) popout.destroy();
  }

  private liveWc(id: unknown): WebContents | null {
    const t = this.find(id);
    return t?.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
  }

  listResourceProcesses(): Array<{ id: string; pid: number }> {
    const out: Array<{ id: string; pid: number }> = [];
    for (const t of this.tabs) {
      const wc = t.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
      if (wc) out.push({ id: t.id, pid: wc.getOSProcessId() });
    }
    return out;
  }

  /** Miniaturas das páginas abertas (id → data URL), uma por vez. */
  async capturePreviews(): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    for (const t of [...this.tabs]) {
      const wc = t.view && !t.view.webContents.isDestroyed() ? t.view.webContents : null;
      if (!wc) continue;
      const url = await captureThumbnail(wc);
      if (url) out[t.id] = url;
    }
    return out;
  }

  closeAll(): void {
    if (this.notifyTimer) clearTimeout(this.notifyTimer);
    this.notifyTimer = null;
    this.closingAll = true;
    try {
      for (const t of this.tabs) this.destroyView(t);
    } finally {
      this.closingAll = false;
    }
  }
}
