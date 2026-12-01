/**
 * Electron main process: windows, tray, the app:// protocol (UI + API), the core utility process
 * and the browser-mode windows.
 */
import {
  BrowserWindow, Menu, MessageChannelMain, Tray, app, autoUpdater as nativeAutoUpdater, ipcMain, net, protocol, safeStorage, session, shell, utilityProcess,
  type IpcMainEvent, type IpcMainInvokeEvent, type UtilityProcess,
} from "electron";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { APP_ID, APP_NAME, applicationMenu, trayImage } from "./app-identity.ts";
import { initLang, onLangChange, setLang as setDesktopLang, tx } from "./i18n.ts";
import { BrowserHost, type DeckSlotRect } from "./browser-host.ts";
import { TabsHost, type OtherRect } from "./tabs-host.ts";
import { BrowserGames } from "./browser-games.ts";
import { menuTemplate, sanitizeMenuItems, sanitizePoint } from "./native-menu.ts";
import { PrivacyTelemetry } from "./privacy-telemetry.ts";
import { withLongImageCache } from "./image-cache.ts";
import { restrictPermissions } from "./session-policy.ts";
import { RestartBackoff } from "./core-restart.ts";
import { UpdateController, updaterIpcHandlers, type UpdateStatus, type UpdaterLike } from "./updater.ts";
import { OverviewPreviews } from "./overview-previews.ts";
import { sumAppMetrics } from "./resource-totals.ts";
import { autoUpdater, DebUpdater } from "electron-updater";
import type { CoreToMain, MainToCore } from "./ipc.ts";

if (process.platform === "win32") app.setAppUserModelId(APP_ID);
app.setAboutPanelOptions({ applicationName: APP_NAME, applicationVersion: app.getVersion() });

const UI_DIR = resolve(__dirname, "ui");
const DATA_DIR = join(app.getPath("userData"), "data");
const KEEPER_FILE = join(app.getPath("userData"), "keeper.bin");
const privacyTelemetry = new PrivacyTelemetry(app.getPath("userData"));

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https://pokeidle.io; " +
  "connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'";
const HUNT_HUBS = "https://pokeidleguide.io https://pokeidle-gg.pages.dev";
const WORKER_CSP = `default-src 'none'; script-src ${HUNT_HUBS}; connect-src ${HUNT_HUBS}; sandbox allow-scripts`;

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } },
]);

if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let core: UtilityProcess | null = null;
let restartTimer: NodeJS.Timeout | null = null;
const coreBackoff = new RestartBackoff();
let quitting = false;
let reqSeq = 1;
const pendingReqs = new Map<number, (r: { status: number; body: unknown; headers: Record<string, string> }) => void>();
type ResourceAccount = { accountId: string; nick: string; mode: "direct" | "browser" };
type ResourceSlice = { cpuPercent: number; memoryMb: number; estimated: boolean };
type ResourceSnapshot = {
  sampledAt: number;
  app: { cpuPercent: number; memoryMb: number };
  games: Array<{ id: string; name: string; cpuPercent: number; memoryMb: number; accounts: Array<ResourceAccount & ResourceSlice> }>;
};
let resourceAccounts: ResourceAccount[] = [];
let latestResources: ResourceSnapshot = { sampledAt: Date.now(), app: { cpuPercent: 0, memoryMb: 0 }, games: [] };
let resourceTimer: NodeJS.Timeout | null = null;

// ---------------------------------------------------------------- atualizações (veja updater.ts)
/**
 * "auto": o atualizador da plataforma (NSIS no Windows, Squirrel no macOS, AppImage no Linux).
 * "manual" (Linux .deb/.tar.gz): só procura a versão nova, nunca baixa nem instala; qualquer atualizador Linux que não
 * dependa do AppImage serve para isso, então usa o do .deb com o download desligado.
 */
function createElectronUpdater(mode: "auto" | "manual"): UpdaterLike {
  return (mode === "manual" && process.platform === "linux" ? new DebUpdater() : autoUpdater) as unknown as UpdaterLike;
}

// Injetada pelo build (build.mjs): o build do macOS foi assinado? Fora do build (testes) conta como assinado.
declare const __TAVERN_MAC_SIGNED__: boolean;
const macSigned = typeof __TAVERN_MAC_SIGNED__ !== "undefined" ? __TAVERN_MAC_SIGNED__ : true;

let lastUpdateStatus: UpdateStatus | null = null;
const updates = new UpdateController({
  isPackaged: app.isPackaged,
  macSigned,
  currentVersion: app.getVersion(),
  platform: process.platform,
  env: process.env,
  prefsFile: join(app.getPath("userData"), "updater.json"),
  createUpdater: createElectronUpdater,
  openExternal: (url) => void shell.openExternal(url),
  // Só quando a instalação vai mesmo fechar o app: aí a janela pode fechar em vez de ir para a bandeja.
  quitSignal: nativeAutoUpdater,
  onQuitForUpdate: () => {
    quitting = true;
  },
  onState: (state) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("updater:state", state);
    // O menu da bandeja mostra "Reiniciar e atualizar" quando a versão nova está pronta.
    if (state.status !== lastUpdateStatus) {
      lastUpdateStatus = state.status;
      tray?.setContextMenu(trayMenu());
    }
  },
});

/** "Verificar atualizações…" dos menus: abre a tela de configurações na parte de atualizações e procura agora. */
function checkUpdatesFromMenu() {
  showMain();
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("updater:show");
  void updates.check();
}

function registerUpdaterIpc() {
  for (const [channel, fn] of Object.entries(updaterIpcHandlers(updates))) {
    ipcMain.handle(channel, (e, ...args: unknown[]) => (fromMain(e) ? fn(...args) : null));
  }
}

const toCore = (m: MainToCore, transfer?: Electron.MessagePortMain[]) => core?.postMessage(m, transfer);

// ---------------------------------------------------------------- keeper (safeStorage)
const keeperAvailable = () => {
  if (!safeStorage.isEncryptionAvailable()) return false;
  // On Linux without a keyring Chromium falls back to a hard-coded key: not worth "remembering".
  return process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text";
};

// ---------------------------------------------------------------- browser mode
const browserHost = new BrowserHost((sid, ev, args) => toCore({ t: "browser.ev", sid, ev, args }), {
  getMainWindow: () => mainWindow,
  onDeckChange: (views) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("deck:state", views);
  },
  onFocusAccount: (accountId) => {
    showMain();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("deck:focus", accountId);
  },
});

// ---------------------------------------------------------------- jogos adicionados pelo endereço (sem automação)
/** Jogos adicionados pelo endereço: cada um no seletor de jogos, com até 4 contas lado a lado. */
const browserGames = new BrowserGames({
  dir: join(app.getPath("userData"), "browser-games"),
  title: APP_NAME,
  getMainWindow: () => mainWindow,
  onGames: (games) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("bgames:state", games);
  },
  onTabs: (gameId, tabs) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("bgame:state", gameId, tabs);
  },
});
const allTabHosts = () => [...browserGames.hosts.values()];

function sanitizeOtherRect(raw: unknown): OtherRect | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const ok = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;
  if (typeof r.id !== "string" || !ok(r.x) || !ok(r.y) || !ok(r.width) || !ok(r.height)) return null;
  return { id: r.id, x: r.x as number, y: r.y as number, width: r.width as number, height: r.height as number };
}

/** Aceita um retângulo, uma lista (até 32) ou null. */
function sanitizeOtherRects(raw: unknown): OtherRect[] {
  const list = Array.isArray(raw) ? raw.slice(0, 32) : raw ? [raw] : [];
  return list.map(sanitizeOtherRect).filter((r): r is OtherRect => r !== null);
}

/** Ações sobre as contas (páginas) de um jogo adicionado pelo endereço. */
function tabActions(host: TabsHost): Record<string, (...args: unknown[]) => unknown> {
  return {
      list: () => host.list(),
      create: (url, name, init) => host.create(url, name, init && typeof init === "object" ? (init as { muted?: unknown; zoom?: unknown }) : {}),
      remove: (id) => host.remove(id),
      rename: (id, name) => host.rename(id, name),
      navigate: (id, url) => host.navigate(id, url),
      "set-home": (id) => host.setHomeToCurrent(id),
      back: (id) => host.back(id),
      forward: (id) => host.forward(id),
      reload: (id) => host.reload(id),
      stop: (id) => host.stop(id),
      home: (id) => host.home(id),
      mute: (id, muted) => host.setMuted(id, muted),
      "mute-all": (muted) => host.setAllMuted(muted),
      zoom: (id, factor) => host.setZoom(id, factor),
      "zoom-all": (factor) => host.setAllZoom(factor),
      move: (id, to) => host.move(id, to),
      "clear-data": (id) => host.clearData(id),
      detach: (id) => host.detach(id),
      redock: (id) => host.redock(id),
      "default-url": () => host.defaultUrl,
      "set-default-url": (url) => host.setDefaultUrl(url),
  };
}

/** Nomes das ações (não dependem do host: as funções só tocam nele quando chamadas). */
const TAB_ACTION_NAMES = Object.keys(tabActions(null as unknown as TabsHost));

function registerBrowserGamesIpc() {
  const handle = (channel: string, fn: (...args: unknown[]) => unknown) =>
    ipcMain.handle(channel, (e, ...args: unknown[]) => {
      if (!fromMain(e)) throw new Error("forbidden");
      return fn(...args);
    });
  handle("bgames:list", () => browserGames.list());
  handle("bgames:add", (url, name) => browserGames.add(url, name));
  handle("bgames:update", (id, patch) => browserGames.update(id, patch));
  handle("bgames:remove", (id) => browserGames.remove(id));
  // Páginas de um jogo: o primeiro argumento é sempre o id do jogo.
  ipcMain.on("bgame:sync", (e, gameId: unknown, rects: unknown) => {
    if (!fromMain(e)) return;
    try {
      browserGames.host(gameId).sync(sanitizeOtherRects(rects));
    } catch {
      /* jogo removido */
    }
  });
  for (const action of TAB_ACTION_NAMES) {
    handle(`bgame:${action}`, (gameId, ...args) => tabActions(browserGames.host(gameId))[action]!(...args));
  }
}

function recordResourceAccounts(raw: unknown) {
  if (!Array.isArray(raw)) return;
  resourceAccounts = raw.flatMap((item): ResourceAccount[] => {
    if (!item || typeof item !== "object") return [];
    const v = item as Record<string, unknown>;
    if (typeof v.accountId !== "string" || typeof v.nick !== "string") return [];
    return [{ accountId: v.accountId, nick: v.nick, mode: v.mode === "browser" ? "browser" : "direct" }];
  });
}

function sampleResources() {
  const metrics = app.getAppMetrics();
  const byPid = new Map(metrics.map((m) => [m.pid, m]));
  const coreMetric = core?.pid ? byPid.get(core.pid) : undefined;
  const rendererAccounts = new Map<number, string[]>();
  for (const item of browserHost.listResourceProcesses()) {
    const ids = rendererAccounts.get(item.pid) ?? [];
    ids.push(item.accountId);
    rendererAccounts.set(item.pid, ids);
  }
  const rendererMetricByAccount = new Map<string, { cpu: number; memory: number }>();
  let rendererCpu = 0;
  let rendererMemory = 0;
  for (const [pid, ids] of rendererAccounts) {
    const metric = byPid.get(pid);
    if (!metric) continue;
    rendererCpu += metric.cpu.percentCPUUsage;
    rendererMemory += metric.memory.workingSetSize / 1024;
    for (const id of ids) {
      const part = rendererMetricByAccount.get(id) ?? { cpu: 0, memory: 0 };
      part.cpu += metric.cpu.percentCPUUsage / ids.length;
      part.memory += metric.memory.workingSetSize / 1024 / ids.length;
      rendererMetricByAccount.set(id, part);
    }
  }
  const coreCpu = coreMetric?.cpu.percentCPUUsage ?? 0;
  const coreMemory = (coreMetric?.memory.workingSetSize ?? 0) / 1024;
  const accountCount = Math.max(1, resourceAccounts.length);
  const accounts = resourceAccounts.map((account) => {
    const renderer = rendererMetricByAccount.get(account.accountId) ?? { cpu: 0, memory: 0 };
    return {
      ...account,
      cpuPercent: renderer.cpu + coreCpu / accountCount,
      memoryMb: renderer.memory + coreMemory / accountCount,
      // Core work is shared by accounts; only the browser renderer portion is process-measured per account.
      estimated: true,
    };
  });
  latestResources = {
    sampledAt: Date.now(),
    app: sumAppMetrics(metrics),
    games: [{ id: "pokeidle", name: "PokéIdle", cpuPercent: coreCpu + rendererCpu, memoryMb: coreMemory + rendererMemory, accounts }],
  };
  for (const { id: gameId, name: gameName } of browserGames.list()) {
    const host = browserGames.host(gameId);
    const procs = host.listResourceProcesses();
    if (procs.length === 0) continue;
    const names = new Map(host.list().map((t) => [t.id, t.name || t.pageTitle || t.homeUrl]));
    const tabAccounts = procs.map(({ id, pid }) => {
      const m = byPid.get(pid);
      return {
        accountId: id,
        nick: names.get(id) ?? id,
        mode: "browser" as const,
        cpuPercent: m?.cpu.percentCPUUsage ?? 0,
        memoryMb: (m?.memory.workingSetSize ?? 0) / 1024,
        estimated: false,
      };
    });
    latestResources.games.push({
      id: gameId,
      name: gameName,
      cpuPercent: tabAccounts.reduce((a, t) => a + t.cpuPercent, 0),
      memoryMb: tabAccounts.reduce((a, t) => a + t.memoryMb, 0),
      accounts: tabAccounts,
    });
  }
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("resources:state", latestResources);
}

function startResourceSampler() {
  if (resourceTimer) clearInterval(resourceTimer);
  sampleResources();
  resourceTimer = setInterval(sampleResources, 2000);
}

const overviewPreviews = new OverviewPreviews({
  shouldCapture: () => !!mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible() && !mainWindow.isMinimized(),
  capture: async () => {
    const games: Record<string, Record<string, string>> = {};
    for (const { id } of browserGames.list()) {
      try {
        games[id] = await browserGames.host(id).capturePreviews();
      } catch {
        /* jogo removido durante a captura: pula */
      }
    }
    return { pokeidle: await browserHost.capturePreviews(), games };
  },
  send: (p) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("overview:previews", p);
  },
});

function fromMain(e: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return (
    !!mainWindow &&
    !mainWindow.isDestroyed() &&
    e.sender === mainWindow.webContents &&
    (!e.senderFrame || e.senderFrame === mainWindow.webContents.mainFrame)
  );
}

function sanitizeSlots(raw: unknown): DeckSlotRect[] {
  if (!Array.isArray(raw)) return [];
  const out: DeckSlotRect[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (
      typeof r.accountId === "string" &&
      typeof r.x === "number" && Number.isFinite(r.x) && r.x >= 0 &&
      typeof r.y === "number" && Number.isFinite(r.y) && r.y >= 0 &&
      typeof r.width === "number" && Number.isFinite(r.width) && r.width >= 0 &&
      typeof r.height === "number" && Number.isFinite(r.height) && r.height >= 0
    ) {
      out.push({ accountId: r.accountId, x: r.x, y: r.y, width: r.width, height: r.height });
    }
  }
  return out;
}

function registerDeckIpc() {
  ipcMain.on("resources:accounts", (e, accounts: unknown) => {
    if (fromMain(e)) recordResourceAccounts(accounts);
  });
  ipcMain.on("overview:watch", (e, on: unknown) => {
    if (fromMain(e)) overviewPreviews.watch(on === true);
  });
  ipcMain.handle("resources:get", (e) => (fromMain(e) ? latestResources : null));
  ipcMain.on("deck:sync", (e, slots: unknown) => {
    if (fromMain(e)) browserHost.syncDeck(sanitizeSlots(slots));
  });
  ipcMain.handle("deck:list", (e) => (fromMain(e) ? browserHost.listDeckViews() : []));
  ipcMain.handle("deck:reload", (e, id: unknown) => {
    if (fromMain(e) && typeof id === "string") browserHost.reloadAccount(id);
  });
  ipcMain.handle("deck:mute", (e, id: unknown, muted: unknown) => {
    if (fromMain(e) && typeof id === "string") browserHost.setMuted(id, Boolean(muted));
  });
  ipcMain.handle("deck:mute-all", (e, muted: unknown) => {
    if (fromMain(e)) browserHost.setAllMuted(Boolean(muted));
  });
  ipcMain.handle("deck:zoom", (e, id: unknown, factor: unknown) => {
    if (fromMain(e) && (id === null || typeof id === "string") && typeof factor === "number" && Number.isFinite(factor)) {
      browserHost.setZoom(id, factor);
    }
  });
  ipcMain.handle("deck:detach", (e, id: unknown) => {
    if (fromMain(e) && typeof id === "string") browserHost.detachAccount(id);
  });
  ipcMain.handle("deck:redock", (e, id: unknown) => {
    if (fromMain(e) && typeof id === "string") browserHost.redockAccount(id);
  });
  // Menus "⋯" nativos: abrem por cima das janelas do jogo sem precisar escondê-las. Devolve o id escolhido ou null.
  ipcMain.handle("ui:menu", (e, rawItems: unknown, rawAt: unknown) => {
    const win = mainWindow;
    const items = sanitizeMenuItems(rawItems);
    if (!fromMain(e) || !win || win.isDestroyed() || items.length === 0) return null;
    const at = sanitizePoint(rawAt);
    return new Promise<string | null>((resolve) => {
      const menu = Menu.buildFromTemplate(menuTemplate(items, (id) => resolve(id)));
      menu.popup({
        window: win,
        ...(at ?? {}),
        // Em alguns sistemas o "fechou" chega antes do clique: espera um instante antes de responder "nada".
        callback: () => setTimeout(() => resolve(null), 80),
      });
    });
  });
}

function registerPrivacyIpc() {
  ipcMain.handle("privacy:get", (e) => (fromMain(e) ? privacyTelemetry.state() : null));
  ipcMain.handle("privacy:update", async (e, choices: unknown) => {
    if (!fromMain(e)) return null;
    return privacyTelemetry.updateChoices(choices);
  });
  // Uso da interface (seção aberta, guia inicial, resumo diário): o filtro e a permissão ficam em privacy-telemetry.ts.
  ipcMain.on("privacy:track", (e, event: unknown) => {
    if (fromMain(e)) privacyTelemetry.track(event);
  });
}

async function onRpc(method: string, args: unknown[]): Promise<unknown> {
  switch (method) {
    case "browser.open": return browserHost.open(args[0] as string, args[1] as never);
    case "browser.send": return browserHost.send(args[0] as string, args[1] as string);
    case "browser.read": return browserHost.readLocalStorage(args[0] as string, args[1] as string);
    case "browser.show": return browserHost.show(args[0] as string);
    case "browser.hide": return browserHost.hide(args[0] as string);
    case "browser.banner": return browserHost.setBanner(args[0] as string, args[1] as string, args[2] as string);
    case "browser.close": return browserHost.close(args[0] as string);
    case "keeper.save": {
      if (!keeperAvailable()) throw new Error("key keeper unavailable");
      const raw = args[0];
      if (typeof raw !== "string" || raw.length === 0 || raw.length > 1024) throw new Error("invalid key");
      mkdirSync(dirname(KEEPER_FILE), { recursive: true });
      const tmp = `${KEEPER_FILE}.${randomUUID()}.tmp`;
      writeFileSync(tmp, safeStorage.encryptString(raw), { mode: 0o600 });
      renameSync(tmp, KEEPER_FILE);
      return null;
    }
    case "keeper.load":
      if (!keeperAvailable()) return null;
      if (!existsSync(KEEPER_FILE)) return null;
      try {
        return safeStorage.decryptString(readFileSync(KEEPER_FILE));
      } catch {
        // Chave do sistema mudou (ex.: o app trocou de nome no macOS): pede a senha mestra de novo.
        return null;
      }
    case "keeper.clear":
      rmSync(KEEPER_FILE, { force: true });
      return null;
  }
  throw new Error(`unknown rpc ${method}`);
}

// ---------------------------------------------------------------- core process
function startCore() {
  mkdirSync(DATA_DIR, { recursive: true });
  const proc = utilityProcess.fork(join(__dirname, "core-host.cjs"), [], {
    serviceName: `${APP_NAME} Core`,
    stdio: "inherit",
    env: {
      ...process.env,
      TAVERN_DATA_DIR: DATA_DIR,
      TAVERN_APP_VERSION: app.getVersion(),
      TAVERN_BROWSER_AVAILABLE: "1",
      TAVERN_KEEPER_AVAILABLE: keeperAvailable() ? "1" : "0",
    },
  });
  core = proc;
  coreBackoff.started();
  proc.on("message", (m: CoreToMain) => {
    if (core !== proc) return;
    if (m.t === "res") {
      pendingReqs.get(m.id)?.(m);
      pendingReqs.delete(m.id);
    } else if (m.t === "rpc") {
      onRpc(m.method, m.args).then(
        (value) => { if (core === proc) proc.postMessage({ t: "rpc.res", id: m.id, ok: true, value }); },
        (e: Error) => { if (core === proc) proc.postMessage({ t: "rpc.res", id: m.id, ok: false, error: e?.message ?? String(e) }); },
      );
    }
  });
  proc.on("exit", (code) => {
    if (core === proc) core = null;
    for (const r of pendingReqs.values()) r({ status: 503, body: { detail: "core restarting" }, headers: {} });
    pendingReqs.clear();
    if (quitting) return;
    const { delayMs, report } = coreBackoff.exited();
    if (code !== 0 && report) privacyTelemetry.reportCoreFailure();
    console.error(`core exited (${code}); restarting in ${delayMs} ms`);
    browserHost.closeAll();
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (quitting) return;
      startCore();
      // O core novo começa do zero (cofre trancado se a chave não está guardada, streams sem inscrição): recarregar a
      // interface refaz tudo, inclusive a tela da senha. O did-finish-load entrega a porta do core novo.
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload();
    }, delayMs);
  });
}

function coreRequest(req: Extract<MainToCore, { t: "req" }>["req"]): Promise<{ status: number; body: unknown; headers: Record<string, string> }> {
  return new Promise((resolve) => {
    if (!core) return resolve({ status: 503, body: { detail: "core not running" }, headers: {} });
    const id = reqSeq++;
    pendingReqs.set(id, resolve);
    toCore({ t: "req", id, req });
  });
}

/** Gives the renderer a direct MessagePort to the core for its streams. */
function connectRenderer(win: BrowserWindow) {
  if (!core || win.isDestroyed()) return;
  const { port1, port2 } = new MessageChannelMain();
  toCore({ t: "port" }, [port1]);
  win.webContents.postMessage("tavern:port", null, [port2]);
  win.webContents.send("resources:state", latestResources);
}

function resolveUiFile(uiRoot: string, pathname: string): { status: number; file?: string; isWorker?: boolean } {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { status: 400 };
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return { status: 400 };
  const root = resolve(uiRoot);
  let file = resolve(root, decoded.replace(/^\/+/, ""));
  const rel = relative(root, file);
  if (rel.startsWith("..") || isAbsolute(rel)) return { status: 403 };
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
  try {
    const realRoot = realpathSync(root);
    const realFile = realpathSync(file);
    const realRel = relative(realRoot, realFile);
    if (realRel.startsWith("..") || isAbsolute(realRel)) return { status: 403 };
    return { status: 200, file: realFile, isWorker: realFile === join(realRoot, "hunt-worker.js") };
  } catch {
    return { status: 404 };
  }
}

// ---------------------------------------------------------------- app:// protocol
function registerProtocol() {
  protocol.handle("app", async (request) => {
    const url = new URL(request.url);
    if (url.host !== "ui") return new Response("forbidden", { status: 403 });
    if (url.pathname.startsWith("/api/")) {
      const text = request.method === "GET" || request.method === "HEAD" ? "" : await request.text();
      let body: unknown = undefined;
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
      }
      const headers: Record<string, string> = {};
      request.headers.forEach((v, k) => (headers[k] = v));
      const res = await coreRequest({
        method: request.method,
        path: url.pathname,
        query: Object.fromEntries(url.searchParams),
        headers,
        body,
      });
      const binary = res.body instanceof Uint8Array;
      const headersOut: Record<string, string> = { ...res.headers };
      return new Response(binary ? (res.body as Uint8Array<ArrayBuffer>) : JSON.stringify(res.body), {
        status: res.status,
        headers: {
          "content-type": binary ? "application/octet-stream" : "application/json",
          "cache-control": "no-store",
          ...headersOut,
        },
      });
    }
    const resolved = resolveUiFile(UI_DIR, url.pathname);
    if (resolved.status !== 200 || !resolved.file) {
      return new Response(resolved.status === 403 ? "forbidden" : "bad request", { status: resolved.status });
    }
    const res = await net.fetch(pathToFileURL(resolved.file).toString());
    const headers = new Headers(res.headers);
    headers.set("content-security-policy", resolved.isWorker ? WORKER_CSP : CSP);
    return new Response(res.body, { status: res.status, headers });
  });
}

// ---------------------------------------------------------------- windows & tray
/** Imagens do pokeidle.io na janela do app ficam 7 dias no cache em disco (veja image-cache.ts). */
function registerImageCache() {
  session.defaultSession.webRequest.onHeadersReceived({ urls: ["https://pokeidle.io/*", "https://*.pokeidle.io/*"] }, (d, cb) => {
    const headers = withLongImageCache(d.url, d.statusCode, d.responseHeaders);
    cb(headers ? { responseHeaders: headers } : {});
  });
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    backgroundColor: "#11131a",
    title: APP_NAME,
    autoHideMenuBar: true,
    // Linux usa este ícone na janela; Windows e macOS usam o do executável/pacote.
    ...(process.platform === "linux" ? { icon: join(__dirname, "icon.png") } : {}),
    webPreferences: { preload: join(__dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());
  mainWindow.webContents.on("will-navigate", (e, target) => {
    if (!target.startsWith("app://ui/")) e.preventDefault();
  });
  mainWindow.webContents.on("did-finish-load", () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents.getURL().startsWith("app://ui/")) {
      connectRenderer(mainWindow);
      mainWindow.webContents.send("deck:state", browserHost.listDeckViews());
      mainWindow.webContents.send("bgames:state", browserGames.list());
      mainWindow.webContents.send("updater:state", updates.state());
    }
  });
  browserHost.attachToMainWindow(mainWindow);
  for (const host of allTabHosts()) host.attachToMainWindow(mainWindow);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "about:blank" || url === "") return { action: "allow" }; // chat pop-out uses about:blank
    openHttpsExternally(url);
    return { action: "deny" };
  });
  // A janela destacada do chat (about:blank) não pode abrir nem virar outra página dentro do app:
  // links dela vão para o navegador do sistema, como os da janela principal.
  mainWindow.webContents.on("did-create-window", (child) => {
    child.webContents.setWindowOpenHandler(({ url }) => {
      openHttpsExternally(url);
      return { action: "deny" };
    });
    child.webContents.on("will-navigate", (e, target) => {
      e.preventDefault();
      openHttpsExternally(target);
    });
  });
  mainWindow.on("closed", () => overviewPreviews.stop());
  // Interface sumiu ou recarregou: o remount reenvia watch(true) se a visão geral estiver aberta.
  mainWindow.webContents.on("render-process-gone", () => overviewPreviews.stop());
  mainWindow.webContents.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) overviewPreviews.stop();
  });
  mainWindow.on("close", (e) => {
    if (quitting) return;
    e.preventDefault(); // keep running in the tray
    mainWindow?.hide();
  });
  void mainWindow.loadURL("app://ui/");
}

function openHttpsExternally(url: string): void {
  try {
    if (new URL(url).protocol === "https:") void shell.openExternal(url);
  } catch { /* ignore invalid external URL */ }
}

function showMain() {
  if (!mainWindow || mainWindow.isDestroyed()) createMainWindow();
  else {
    mainWindow.show();
    mainWindow.focus();
  }
}

function trayMenu() {
  const update = updates.state();
  return Menu.buildFromTemplate([
    { label: tx({ pt: "Abrir o painel", en: "Open the dashboard", es: "Abrir el panel" }), click: showMain },
    { type: "separator" },
    ...(update.status === "downloaded"
      ? [{ label: tx({ pt: "Reiniciar e atualizar", en: "Restart and update", es: "Reiniciar y actualizar" }), click: () => void updates.installNow() }]
      : update.status === "manual"
        ? [{ label: tx({ pt: "Baixar a versão {v}…", en: "Download version {v}…", es: "Descargar la versión {v}…" }, { v: update.version ?? "" }), click: () => void updates.openDownload() }]
        : []),
    ...(update.status !== "disabled"
      ? [{ label: tx({ pt: "Verificar atualizações…", en: "Check for Updates…", es: "Buscar actualizaciones…" }), click: checkUpdatesFromMenu }]
      : []),
    { type: "separator" },
    { label: tx({ pt: "Sair", en: "Quit", es: "Salir" }), click: () => app.quit() },
  ]);
}

/** Itens extras do menu do app (macOS). Sem atualizador (desenvolvimento), sem o "Verificar atualizações…". */
function appMenuExtras() {
  return updates.state().status === "disabled" ? {} : { onCheckUpdates: checkUpdatesFromMenu };
}

function createTray() {
  tray = new Tray(trayImage(join(__dirname, "tray")));
  tray.setToolTip(APP_NAME);
  tray.setContextMenu(trayMenu());
  tray.on("click", showMain);
}

app.on("second-instance", showMain);
app.on("activate", showMain); // macOS: clique no ícone do Dock
app.on("before-quit", () => {
  if (!quitting) privacyTelemetry.recordQuit();
  quitting = true;
  updates.stop();
  if (resourceTimer) clearInterval(resourceTimer);
  if (restartTimer) clearTimeout(restartTimer);
  restartTimer = null;
  browserHost.closeAll();
  for (const host of allTabHosts()) host.closeAll();
  toCore({ t: "shutdown" });
});
app.on("window-all-closed", () => {
  /* stays alive in the tray */
});

app.whenReady().then(async () => {
  // Idioma da bandeja e do menu: o último escolhido na interface, ou o do sistema.
  initLang(join(app.getPath("userData"), "ui-lang.json"), app.getLocale());
  onLangChange(() => {
    Menu.setApplicationMenu(applicationMenu(process.platform, appMenuExtras()));
    tray?.setContextMenu(trayMenu());
  });
  ipcMain.on("ui:lang", (e, lang: unknown) => {
    if (fromMain(e)) setDesktopLang(lang);
  });
  Menu.setApplicationMenu(applicationMenu(process.platform, appMenuExtras()));
  registerDeckIpc();
  registerPrivacyIpc();
  registerUpdaterIpc();
  registerBrowserGamesIpc();
  browserGames.load();
  startResourceSampler();
  registerProtocol();
  registerImageCache();
  restrictPermissions(session.defaultSession);
  await privacyTelemetry.start();
  startCore();
  createMainWindow();
  for (const host of allTabHosts()) host.start();
  createTray();
  updates.start();
});
