/**
 * Transport between the UI and the core.
 *  - Desktop (Electron): `window.tavern` is exposed by the preload; streams come over a MessagePort and the
 *    API is served by the `app://` protocol (same-origin fetch, so `fetch("/api/...")` works unchanged).
 *  - Browser (pnpm dev:ui): no core; lib/mock.ts feeds fake data and streams never open.
 * Telemetry arrives delta-encoded and is rebuilt here into the classic snapshot message,
 * reusing the same object for accounts that did not change (cheap React re-renders).
 */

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

export interface DeckBridge {
  sync(slots: DeckSlotRect[]): void;
  list(): Promise<DeckViewInfo[]>;
  onChange(cb: (views: DeckViewInfo[]) => void): () => void;
  onFocus(cb: (accountId: string) => void): () => void;
  reload(accountId: string): Promise<void>;
  setMuted(accountId: string, muted: boolean): Promise<void>;
  setAllMuted(muted: boolean): Promise<void>;
  setZoom(accountId: string | null, factor: number): Promise<void>;
  detach(accountId: string): Promise<void>;
  redock(accountId: string): Promise<void>;
}

export interface OtherTabInfo {
  id: string;
  name: string;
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
  /** Último retrato da página: fica no lugar dela enquanto um menu/modal da interface está por cima. */
  previewDataUrl?: string;
  /** Processo da página caiu ou a carga principal falhou (null = sem problema). */
  problem: "crashed" | "load-failed" | null;
}

export type TabRect = { id: string; x: number; y: number; width: number; height: number };

/**
 * Contas de um jogo adicionado pelo endereço (desktop): até 4 páginas lado a lado, cada uma com sessão própria e
 * sem nenhuma automação.
 */
export interface TabGroupBridge {
  list(): Promise<OtherTabInfo[]>;
  onChange(cb: (tabs: OtherTabInfo[]) => void): () => void;
  /** Onde cada página aparece agora; as que ficarem de fora são escondidas. */
  sync(rects: TabRect | TabRect[] | null): void;
  /** Sem URL (null), usa a URL padrão do grupo. */
  create(url: string | null, name: string, init?: { muted?: boolean; zoom?: number }): Promise<OtherTabInfo>;
  remove(id: string): Promise<void>;
  rename(id: string, name: string): Promise<void>;
  navigate(id: string, url: string): Promise<void>;
  setHome(id: string): Promise<void>;
  back(id: string): Promise<void>;
  forward(id: string): Promise<void>;
  reload(id: string): Promise<void>;
  stop(id: string): Promise<void>;
  home(id: string): Promise<void>;
  setMuted(id: string, muted: boolean): Promise<void>;
  setAllMuted(muted: boolean): Promise<void>;
  setZoom(id: string, factor: number): Promise<void>;
  setAllZoom(factor: number): Promise<void>;
  move(id: string, to: number): Promise<void>;
  clearData(id: string): Promise<void>;
  detach(id: string): Promise<void>;
  redock(id: string): Promise<void>;
  getDefaultUrl(): Promise<string | null>;
  setDefaultUrl(url: string): Promise<string>;
}

/** Jogo adicionado pela pessoa a partir do endereço (desktop). */
export interface BrowserGame {
  id: string;
  name: string;
  url: string;
  /** Favicon do site (data: URL). */
  icon?: string;
}

export interface BrowserGamesBridge {
  list(): Promise<BrowserGame[]>;
  add(url: string, name: string): Promise<BrowserGame>;
  update(id: string, patch: { name?: string; url?: string }): Promise<BrowserGame>;
  remove(id: string): Promise<void>;
  onChange(cb: (games: BrowserGame[]) => void): () => void;
  /** Contas (páginas) de um jogo: até 4, cada uma com sessão própria. */
  accounts(gameId: string): TabGroupBridge;
}

export interface ResourceAccountUsage {
  accountId: string;
  nick: string;
  mode: "direct" | "browser";
  cpuPercent: number;
  memoryMb: number;
  estimated: boolean;
}

export interface ResourceGameUsage {
  id: string;
  name: string;
  cpuPercent: number;
  memoryMb: number;
  accounts: ResourceAccountUsage[];
}

export interface ResourceSnapshot {
  sampledAt: number;
  app: { cpuPercent: number; memoryMb: number };
  games: ResourceGameUsage[];
}

export interface ResourcesBridge {
  get(): Promise<ResourceSnapshot | null>;
  setAccounts(accounts: Array<{ accountId: string; nick: string; mode: "direct" | "browser" }>): void;
  onChange(cb: (snapshot: ResourceSnapshot) => void): () => void;
}

export type OverviewPreviewsPayload = {
  pokeidle: Record<string, string>;
  games: Record<string, Record<string, string>>;
};

export interface OverviewBridge {
  watch(on: boolean): void;
  onPreviews(cb: (p: OverviewPreviewsPayload) => void): () => void;
}

export interface PrivacyTelemetryState {
  analyticsAvailable: boolean;
  diagnosticsAvailable: boolean;
  analyticsHost: string;
  diagnosticsHost: string;
  choices: { analytics: boolean; diagnostics: boolean };
  consentUpdatedAt: string | null;
  referenceId: string | null;
  controller: string;
  contact: string;
}

export interface PrivacyBridge {
  get(): Promise<PrivacyTelemetryState | null>;
  update(choices: { analytics: boolean; diagnostics: boolean }): Promise<PrivacyTelemetryState | null>;
  /** Uso da interface; o processo principal filtra e só envia com permissão (veja lib/usage.ts). */
  track?(event: unknown): void;
}

/** Estado da atualização do app (desktop; veja apps/desktop/src/updater.ts). */
export type UpdateStatus = "disabled" | "idle" | "checking" | "up-to-date" | "downloading" | "downloaded" | "manual" | "error";

export interface UpdatePrefs {
  autoCheck: boolean;
  beta: boolean;
}

export interface UpdateState {
  status: UpdateStatus;
  currentVersion: string;
  version: string | null;
  percent: number | null;
  releaseUrl: string | null;
  /** null = atualiza sozinho; senão, por que esta instalação só recebe o link para baixar. */
  manualReason: "linux-package" | "mac-unsigned" | null;
  error: string | null;
  lastCheckedAt: number | null;
  prefs: UpdatePrefs;
}

export interface UpdatesBridge {
  get(): Promise<UpdateState | null>;
  check(): Promise<UpdateState | null>;
  /** "Reiniciar e atualizar" (ou abre a página da versão, se for para baixar manualmente). */
  install(): Promise<boolean | null>;
  download(): Promise<boolean | null>;
  setPrefs(patch: Partial<UpdatePrefs>): Promise<UpdateState | null>;
  onChange(cb: (state: UpdateState) => void): () => void;
  /** O menu "Verificar atualizações…" pede para mostrar a parte de atualizações das configurações. */
  onShow(cb: () => void): () => void;
}

export type NativeMenuItem =
  | { type: "separator" }
  | { type?: "normal" | "checkbox"; id: string; label: string; enabled?: boolean; checked?: boolean };

export interface TavernBridge {
  desktop: true;
  platform: string;
  privacy?: PrivacyBridge;
  updates?: UpdatesBridge;
  subscribe(topic: string, cb: (msg: unknown) => void): () => void;
  /** Idioma do app (bandeja, menus e janelas do sistema seguem a interface). */
  setLang?(lang: "pt" | "en" | "es"): void;
  /** Menu nativo do sistema, desenhado por cima das janelas do jogo (desktop). */
  menu?(items: NativeMenuItem[], at?: { x: number; y: number }): Promise<string | null>;
  deck?: DeckBridge;
  browserGames?: BrowserGamesBridge;
  resources?: ResourcesBridge;
  overview?: OverviewBridge;
}

declare global {
  interface Window {
    tavern?: TavernBridge;
  }
}

export const isDesktop = (): boolean => typeof window !== "undefined" && Boolean(window.tavern?.desktop);

export interface Stream {
  onopen: (() => void) | null;
  onjson: ((msg: any) => void) | null;
  onclose: (() => void) | null;
  close(): void;
}

type Account = { id: string } & Record<string, unknown>;

/** Rebuilds {type:"snapshot", ts, accounts} from {type:"telemetry.delta", ...}. */
export function createTelemetryDecoder() {
  const accounts = new Map<string, Account>();
  let order: string[] = [];
  let extra: Record<string, unknown> = {};
  return (msg: any): any => {
    if (!msg || msg.type !== "telemetry.delta") return msg;
    if (msg.full) accounts.clear();
    for (const id of msg.remove ?? []) accounts.delete(id);
    for (const [id, acc] of Object.entries(msg.upsert ?? {})) accounts.set(id, acc as Account);
    if (Array.isArray(msg.order)) order = msg.order;
    if (msg.extra) extra = msg.extra;
    return { ...extra, type: "snapshot", ts: msg.ts, accounts: order.map((id) => accounts.get(id)).filter(Boolean) };
  };
}

export function openStream(topic: string): Stream {
  const decode = topic === "telemetry" ? createTelemetryDecoder() : (m: unknown) => m;
  const stream: Stream = { onopen: null, onjson: null, onclose: null, close: () => {} };

  if (!isDesktop()) return stream;
  let off: (() => void) | null = null;
  queueMicrotask(() => {
    off = window.tavern!.subscribe(topic, (m) => stream.onjson?.(decode(m)));
    stream.onopen?.();
  });
  stream.close = () => {
    off?.();
    stream.onclose?.();
  };
  return stream;
}
