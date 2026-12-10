import {
  AsyncEvent,
  BrowserFrameConnection,
  ConnectionClosedError,
  DirectSocket,
  InvalidStatusError,
  TaskGroup,
  TimeoutError,
  callLater,
  createLogger,
  fmtThousands,
  isDict,
  isNum,
  monotonic,
  msgs,
  now,
  pyInt,
  pyRound,
  sleep,
  sorted,
  truthy,
  tx,
  withTimeout,
  type BrowserBridge,
  type Cancellable,
  type Dict,
  type FrameConnection,
  type Msg,
} from "@tavern/core";
import * as config from "./config.ts";
import { HuntManager } from "./hunt.ts";
import { BallManager } from "./balls.ts";
import { MarketClient } from "./market.ts";
import { InventoryView } from "./inventory.ts";
import { PvpManager } from "./pvp.ts";
import { FeaturesManager } from "./features.ts";
import {
  AutoRestock,
  ShopManager,
  ballIdsResolver,
  potionIdsResolver,
  reviveIdsResolver,
  KNOWN_POTION_IDS,
  POTION_FALLBACK_ORDER,
} from "./shop.ts";
import { DailyStats, Notifier, GOLD, RED, GREEN, fmtDuration } from "./notify.ts";
import { normalizeTiers, effectiveTier, regionOfHunt } from "./maps.ts";
import { podeResgatar, PASSE_NIVEL_MIN } from "./battle-pass.ts";
import { SessionItems, SessionStore, ShinyTracker, ITEM_LABELS, TRACKED } from "./session-stats.ts";
import { itemName } from "./item-labels.ts";
import { BALL_NAMES } from "./data/game-data.ts";
import { captureFields, captureThumb } from "./capture-notify.ts";
/** Quanto a notificação de captura espera pelo evento `capturado` (dados completos) antes de sair sem eles. */
export const CAPTURE_DETAIL_WAIT_MS = 2500;
interface CaptureNote {
  name: string;
  shiny: boolean;
  level: unknown;
  extra: Array<[string, string, boolean]>;
  timer: ReturnType<typeof setTimeout>;
}

const log = createLogger("conn");
const m = msgs({
  sessaoInvalida: {
    pt: "Sessão inválida ou expirada: reimporte a conta",
    en: "Invalid or expired session: re-import the account",
    es: "Sesión no válida o caducada: vuelve a importar la cuenta",
  },
  contaBanida: { pt: "Conta banida pelo jogo", en: "Account banned by the game", es: "Cuenta baneada por el juego" },
  ipBanido: { pt: "Rede (IP) banida pelo jogo", en: "Network (IP) banned by the game", es: "Red (IP) baneada por el juego" },
  provedorBanido: { pt: "Provedor de rede banido pelo jogo", en: "Network provider banned by the game", es: "Proveedor de red baneado por el juego" },
  contaExcluida: { pt: "Conta excluída", en: "Account deleted", es: "Cuenta eliminada" },
  precisaNick: {
    pt: "A conta precisa escolher um nick dentro do jogo",
    en: "The account needs to choose a nick in the game",
    es: "La cuenta necesita elegir un nick dentro del juego",
  },
  servidorReiniciou: { pt: "O jogo reiniciou o servidor.", en: "The game restarted the server.", es: "El juego reinició el servidor." },
  conexaoInterrompida: {
    pt: "A conexão com o jogo foi interrompida.",
    en: "The connection to the game was interrupted.",
    es: "La conexión con el juego se interrumpió.",
  },
  demorou: { pt: "O jogo demorou demais para responder.", en: "The game took too long to respond.", es: "El juego tardó demasiado en responder." },
  semConexao: {
    pt: "Sem conexão com o jogo (rede instável ou servidor fora do ar).",
    en: "No connection to the game (unstable network or server down).",
    es: "Sin conexión con el juego (red inestable o servidor caído).",
  },
  erroInesperado: {
    pt: "Erro inesperado na conexão; reconectando.",
    en: "Unexpected connection error; reconnecting.",
    es: "Error inesperado en la conexión; reconectando.",
  },
  redeLimite: {
    pt: "Rede no limite de contas online: tente de novo em instantes",
    en: "Network at the online account limit: try again in a moment",
    es: "Red en el límite de cuentas en línea: inténtalo de nuevo en un momento",
  },
  welcomeTimeout: { pt: "welcome não recebido em {s}s", en: "welcome not received within {s}s", es: "welcome no recibido en {s}s" },
  httpUpgrade: { pt: "HTTP {status} no upgrade", en: "HTTP {status} on upgrade", es: "HTTP {status} en el upgrade" },
  conexaoFechada: { pt: "Conexão fechada (code {code})", en: "Connection closed (code {code})", es: "Conexión cerrada (code {code})" },
  falhaRede: { pt: "Falha de rede", en: "Network failure", es: "Fallo de red" },
  voltou: { pt: "🟢 Voltou ao ar.", en: "🟢 Back online.", es: "🟢 De vuelta en línea." },
  tempoFora: { pt: "Tempo fora", en: "Time offline", es: "Tiempo fuera" },
  bloqueadaAoEntrar: { pt: "⛔ Conta bloqueada ao entrar.", en: "⛔ Account blocked on sign-in.", es: "⛔ Cuenta bloqueada al iniciar sesión." },
  motivo: { pt: "Motivo", en: "Reason", es: "Motivo" },
  loginBloqueado: { pt: "Login bloqueado pelo jogo.", en: "Sign-in blocked by the game.", es: "Inicio de sesión bloqueado por el juego." },
  caiu: { pt: "🔴 Caiu.", en: "🔴 Went down.", es: "🔴 Se cayó." },
  quedaConexao: { pt: "queda de conexão", en: "connection dropped", es: "caída de conexión" },
  automacaoPausada: { pt: "Automação pausada", en: "Automation paused", es: "Automatización pausada" },
  automacaoAtiva: { pt: "Automação ativa", en: "Automation active", es: "Automatización activa" },
  navegadorIndisponivel: { pt: "Navegador indisponível", en: "Browser unavailable", es: "Navegador no disponible" },
  pausadaManual: { pt: "Conta pausada manualmente", en: "Account paused manually", es: "Cuenta pausada manualmente" },
  contaBloqueada: { pt: "Conta bloqueada", en: "Account blocked", es: "Cuenta bloqueada" },
  pausadaPainel: { pt: "Pausada manualmente pelo painel.", en: "Paused manually from the dashboard.", es: "Pausada manualmente desde el panel." },
  parouResponder: { pt: "O jogo parou de responder; reconectando.", en: "The game stopped responding; reconnecting.", es: "El juego dejó de responder; reconectando." },
  encerrou: { pt: "O jogo encerrou a conexão.", en: "The game closed the connection.", es: "El juego cerró la conexión." },
  loginExterno: {
    pt: "A conta foi aberta em outro lugar (login externo).",
    en: "The account was opened somewhere else (external sign-in).",
    es: "La cuenta se abrió en otro lugar (inicio de sesión externo).",
  },
  loginRecusado: { pt: "O jogo recusou o login da conta.", en: "The game refused the account's sign-in.", es: "El juego rechazó el inicio de sesión de la cuenta." },
  novaTentativa: { pt: " Nova tentativa em {mins} min.", en: " Retrying in {mins} min.", es: " Nuevo intento en {mins} min." },
  redeAtingiu: {
    pt: "A rede atingiu o limite de contas online.",
    en: "The network reached the online account limit.",
    es: "La red alcanzó el límite de cuentas en línea.",
  },
  bola: { pt: "Bola #{id}", en: "Ball #{id}", es: "Ball #{id}" },
  item: { pt: "Item #{id}", en: "Item #{id}", es: "Objeto #{id}" },
  pocao: { pt: "Poção #{id}", en: "Potion #{id}", es: "Poción #{id}" },
  erroCompraTitulo: { pt: "{nick} — Erro na compra automática", en: "{nick} — Auto-buy error", es: "{nick} — Error en la compra automática" },
  erroCompra: {
    pt: "❌ Não foi possível comprar **{qty}× {label}**.",
    en: "❌ Couldn't buy **{qty}× {label}**.",
    es: "❌ No se pudo comprar **{qty}× {label}**.",
  },
  goldAtual: { pt: "Gold atual", en: "Current gold", es: "Oro actual" },
  passeResgatado: {
    pt: "🎫 **Passe de Batalha:** dia **{dia}** resgatado automaticamente!",
    en: "🎫 **Battle Pass:** day **{dia}** claimed automatically!",
    es: "🎫 **Pase de Batalla:** ¡día **{dia}** reclamado automáticamente!",
  },
  contaOffline: { pt: "conta offline", en: "account offline", es: "cuenta desconectada" },
  shinyEncontrou: { pt: "✨ encontrou um shiny{label}!", en: "✨ found a shiny{label}!", es: "✨ ¡encontró un shiny{label}!" },
  selvagem: { pt: "Selvagem #{slot}", en: "Wild #{slot}", es: "Salvaje #{slot}" },
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  pokebola: { pt: "Pokébola", en: "Poké Ball", es: "Poké Ball" },
  chance: { pt: "Chance", en: "Chance", es: "Probabilidad" },
  capturouShiny: { pt: "✨ Capturou um shiny **{name}**!", en: "✨ Caught a shiny **{name}**!", es: "✨ ¡Capturó un shiny **{name}**!" },
  capturou: { pt: "🎯 Capturou **{name}**!", en: "🎯 Caught **{name}**!", es: "🎯 ¡Capturó **{name}**!" },
  pegou: { pt: "💎 pegou **{n}× {label}**", en: "💎 got **{n}× {label}**", es: "💎 consiguió **{n}× {label}**" },
  totalDia: { pt: "Total no dia", en: "Total today", es: "Total del día" },
  centro: { pt: "Centro Pokémon", en: "Pokémon Center", es: "Centro Pokémon" },
  casa: { pt: "Casa", en: "House", es: "Casa" },
  arenaBoss: { pt: "Arena de Boss", en: "Boss arena", es: "Arena de Boss" },
  mistico: { pt: "Encontro Místico", en: "Mythic encounter", es: "Encuentro místico" },
  safari: { pt: "Zona Safari", en: "Safari Zone", es: "Zona Safari" },
  foraHunt: { pt: "Fora de hunt", en: "Not hunting", es: "Fuera de hunt" },
  semRope: {
    pt: "A conta não tem Escape Rope na mochila.",
    en: "The account has no Escape Rope in the bag.",
    es: "La cuenta no tiene Escape Rope en la mochila.",
  },
  autoHunt: {
    pt: "🗺️ **Auto-Hunt:** trocando automaticamente para **{nome}** (Nv. {nivel}).",
    en: "🗺️ **Auto-Hunt:** switching automatically to **{nome}** (Lv. {nivel}).",
    es: "🗺️ **Auto-Hunt:** cambiando automáticamente a **{nome}** (Nv. {nivel}).",
  },
  autoCentro: {
    pt: "🏥 **Auto-Centro de emergência:** {nome} atingiu **{hp}% HP** sem poções.",
    en: "🏥 **Emergency Auto-Center:** {nome} reached **{hp}% HP** with no potions.",
    es: "🏥 **Auto-Centro de emergencia:** {nome} llegó a **{hp}% HP** sin pociones.",
  },
  pausadaCentro: {
    pt: "Pausada no Pokécentro pelo painel (sem reconectar).",
    en: "Paused at the Pokémon Center from the dashboard (no reconnect).",
    es: "Pausada en el Centro Pokémon desde el panel (sin reconectar).",
  },
});
const size = (x: any) => x.length;
function contains(collection: any, value: any) {
  return collection instanceof Map || collection instanceof Set
    ? collection.has(value)
    : Array.isArray(collection)
      ? collection.includes(value)
      : Object.hasOwn(collection, value);
}
export const State = {
  DISCONNECTED: "DISCONNECTED",
  CONNECTING: "CONNECTING",
  AUTHENTICATING: "AUTHENTICATING",
  ONLINE: "ONLINE",
  PAUSED_COOLDOWN: "PAUSED_COOLDOWN",
  PAUSED_MANUAL: "PAUSED_MANUAL",
  BLOCKED: "BLOCKED",
} as const;
export type State = (typeof State)[keyof typeof State];
export class AuthRejected extends Error {}
export class NetworkFull extends Error {}
export class AccountBlocked extends Error {
  kind: string;
  detail: string;
  constructor(kind: string, detail: string) {
    super(detail);
    this.kind = kind;
    this.detail = detail;
  }
}
export const BLOCKING_KEYS: Record<string, [string, Msg]> = {
  "auth.sessaoInvalida": ["invalid", m.sessaoInvalida],
  "auth.precisaLogin": ["invalid", m.sessaoInvalida],
  "auth.contaBanida": ["banned", m.contaBanida],
  "auth.ipBanido": ["net_banned", m.ipBanido],
  "auth.provedorBanido": ["net_banned", m.provedorBanido],
  "auth.contaExcluida": ["deleted", m.contaExcluida],
  "login.precisaNick": ["needs_nick", m.precisaNick],
};
export const NETWORK_FULL_KEYS = new Set(["login.limiteOnlineIp", "login.limiteOnlineIpLista"]);
export const NETWORK_FULL_RETRY_S = 30,
  SIM_SLUG_MAX_LEVEL_DRIFT = 25;
export function friendlyReason(e: unknown) {
  if (e instanceof ConnectionClosedError)
    return e.code === 1012 ? tx(m.servidorReiniciou) : tx(m.conexaoInterrompida);
  if (e instanceof TimeoutError) return tx(m.demorou);
  if (e instanceof Error && "code" in e)
    return tx(m.semConexao);
  return tx(m.erroInesperado);
}
export function _parse(raw: string): Dict {
  try {
    const data = JSON.parse(raw);
    return isDict(data) ? data : {};
  } catch {
    return {};
  }
}
export function buildHello(acc: config.AccountConfig) {
  return JSON.stringify({
    t: "hello",
    nick: acc.nick,
    token: acc.token,
    delta: 1,
    dispositivo: acc.deviceId,
  });
}
function checkErro(msg: Dict) {
  if (msg.t !== "erro") return;
  if (Object.hasOwn(BLOCKING_KEYS, msg.chave)) {
    const [kind, reasonMsg] = BLOCKING_KEYS[msg.chave];
    const reason = tx(reasonMsg);
    throw new AccountBlocked(
      kind,
      kind === "banned" && msg.motivoBan ? reason + ": " + msg.motivoBan : reason,
    );
  }
  if (NETWORK_FULL_KEYS.has(msg.chave)) throw new NetworkFull(msg.chave);
}
async function welcomeFrame(ws: FrameConnection, seconds: number) {
  return withTimeout(
    (async () => {
      for await (const raw of ws.messages()) {
        const msg = _parse(raw);
        checkErro(msg);
        if (msg.t === "welcome") return msg;
      }
      throw new ConnectionClosedError(null);
    })(),
    seconds,
  );
}
export async function probeAccount(acc: config.AccountConfig, wsUrl: string, timeout = 25): Promise<Dict> {
  let ws: FrameConnection | null = null;
  try {
    ws = await DirectSocket.connect(wsUrl, {
      openTimeout: 20,
    });
    await ws.send(buildHello(acc));
    const w = await welcomeFrame(ws, timeout);
    return {
      ok: true,
      kind: "ok",
      detail: "",
      nick: w.estado?.nick ?? null,
      level: w.estado?.level ?? null,
      hunts: (w.hunts ?? []).filter(isDict).map((h: Dict) => h.slug ?? null),
    };
  } catch (e) {
    if (e instanceof AccountBlocked) return { ok: false, kind: e.kind, detail: e.detail };
    if (e instanceof NetworkFull)
      return {
        ok: false,
        kind: "net_full",
        detail: tx(m.redeLimite),
      };
    if (e instanceof TimeoutError)
      return { ok: false, kind: "timeout", detail: tx(m.welcomeTimeout, { s: timeout }) };
    if (e instanceof InvalidStatusError)
      return { ok: false, kind: "http", detail: tx(m.httpUpgrade, { status: e.status }) };
    if (e instanceof ConnectionClosedError)
      return { ok: false, kind: "closed", detail: tx(m.conexaoFechada, { code: String(e.code) }) };
    return { ok: false, kind: "network", detail: tx(m.falhaRede) };
  } finally {
    await ws?.close();
  }
}
export class AccountConnection {
  acc: config.AccountConfig;
  settings: config.Settings;
  notifier: Notifier;
  daily: DailyStats | null;
  browser: BrowserBridge | null;
  state: State = State.DISCONNECTED;
  _wasOnline = false;
  _downSince: number | null = null;
  _downAlerted = false;
  _silentClose = false;
  _onlineSince: number | null = null;
  _downTimer: Cancellable | null = null;
  _downReason = "";
  manualPaused = false;
  onManualPauseChanged?: (id: number, paused: boolean) => void;
  onFarmPauseChanged?: (id: number, paused: boolean) => void;
  /** Só decisões da pessoa (reason "manual"); a pausa temporária por mexer na janela não é salva. */
  onAutomationPausedChanged?: (id: number, paused: boolean) => void;
  _pauseDisconnectWhenCenter = false;
  _pauseCenterSentAt = 0;
  _pauseAttempts = 0;
  _activeWs: FrameConnection | null = null;
  _wakeEvent = new AsyncEvent();
  block: Dict | null = null;
  lastReason = "";
  _lastFrame = monotonic();
  chatMuteUntil = 0;
  onAuthStatus: ((id: number, status: string, detail: string) => void) | null = null;
  onTokenRenewed: ((id: number, token: string) => void) | null = null;
  onCapture: ((data: Dict) => void) | null = null;
  onChat: ((c: AccountConnection, msg: Dict) => void) | null = null;
  onFicha: typeof this.onChat = null;
  onPvpMonth: typeof this.onChat = null;
  onPvpTable: typeof this.onChat = null;
  onOnline: ((c: AccountConnection) => Promise<unknown> | void) | null = null;
  estado: Dict = {};
  hunts: Dict[] = [];
  mercadoCfg: Dict = {};
  _rareLast: Dict | null = null;
  passClaim: Dict | null = null;
  passClaimSeq = 0;
  outlandTiers = normalizeTiers(null);
  itensNossos: Dict = {};
  tiposBoost: Dict = {};
  bossesJogaveis: Dict[] = [];
  /** Do `welcome`, o que a ficha "Copiar p/ ChatGPT" do jogo usa (potências, multiplicador shiny, refino, Pokédex da Outland). */
  fichaCfg: Dict = {};
  sessionStarted: number | null = null;
  sessionItems = new SessionItems();
  shinies = new ShinyTracker();
  _sessionKey: string;
  sessionStore = SessionStore.shared();
  hunt: HuntManager;
  balls: BallManager;
  shop: ShopManager;
  market: MarketClient;
  inventory: InventoryView;
  pvp: PvpManager;
  features: FeaturesManager;
  restockers: AutoRestock[] = [];
  pendingHunt: string | null = null;
  _pendingHuntExplicit = false;
  farmPaused = false;
  _farmPausePendingCenter = false;
  _farmResumeSlug: string | null = null;
  _savedAutoVoltarHunt: boolean | null = null;
  _lastCenterTryAt = 0;
  _lastPotionFallbackAt = -Infinity;
  _lastAutoCenterAt = -Infinity;
  _lastAutoHuntAt = -Infinity;
  _simSlugCtx: [number | null, number] | null = null;
  _lastPassClaimAt = -Infinity;
  _autoPassClaiming = false;
  _centerReturnSlug: string | null = null;
  /** Já pediu `centro.curar` nesta visita ao Centro (zera ao sair da praça e a cada conexão). */
  _centerHealSent = false;
  /** Capturas esperando o evento `capturado` (dados completos) antes de notificar; sem ele, sai a versão simples. */
  _captureNotes: CaptureNote[] = [];
  /** Capturas já notificadas pelo `capturado` (nome + quando), para a bola que chegar depois não duplicar. */
  _captureSent: Array<{ name: string; at: number }> = [];
  _NOT_RARE_CATEGORIES = new Set(["stone", "heal", "revive"]);
  automationGeneration = 0;
  _automaticActions = new AbortController();
  automationPaused = false;
  automationReason: "manual" | "user-input" | null = null;
  _handoff = false;
  _switching = false;
  _resumeTimer: Cancellable | null = null;
  constructor(
    account: config.AccountConfig,
    settings: config.Settings,
    notifier: Notifier | null = null,
    daily: DailyStats | null = null,
    {
      browser = null,
      startAutomationPaused = false,
      startManualPaused = false,
      startFarmPaused = false,
    }: {
      browser?: BrowserBridge | null;
      startAutomationPaused?: boolean;
      startManualPaused?: boolean;
      startFarmPaused?: boolean;
    } = {},
  ) {
    this.acc = account;
    this.settings = settings;
    this.notifier = notifier ?? new Notifier("");
    this.daily = daily;
    this.browser = browser;
    this.manualPaused = startManualPaused;
    this.farmPaused = startFarmPaused;
    if (startAutomationPaused) {
      this.automationPaused = true;
      this.automationReason = "manual";
    }
    this._sessionKey = "acc" + account.index;
    const saved = this.sessionStore.get(this._sessionKey);
    if (isNum(saved?.started_at)) this.sessionStarted = saved.started_at;
    for (const key of Object.keys(this.sessionItems.gained))
      if (Number.isInteger(saved?.gained?.[key])) this.sessionItems.gained[key] = saved!.gained[key];
    for (const key of ["seen", "captured"] as const)
      if (Number.isInteger(saved?.shinies?.[key]) && saved!.shinies[key] >= 0)
        this.shinies[key] = saved!.shinies[key];
    const isAutomationPaused = () => this.automationPaused;
    this.hunt = new HuntManager(account.name, this.estado, this.hunts);
    if (daily) this.hunt.onKill = (xp, gold) => daily.addKill(this.acc.nick, xp, gold);
    this.balls = new BallManager(account.name, this.estado, account.ballPriority, {
      enabled: account.autoCatch,
      isAutomationPaused,
    });
    this.shop = new ShopManager(account.name, this.estado);
    this.shop.onBuyError = this._onBuyError.bind(this);
    this.market = new MarketClient(account.name, this.estado);
    this.inventory = new InventoryView(this.estado);
    this.pvp = new PvpManager(account.name, this.estado, { auto: account.pvpAuto, isAutomationPaused });
    this.features = new FeaturesManager(this, { isAutomationPaused });
    this.rebuildRestockers();
  }
  rebuildRestockers() {
    const a = this.acc;
    this.restockers = [];
    const add = (kind: string, getIds: () => number[], threshold: number, qty: number) =>
      this.restockers.push(
        new AutoRestock(a.name, this.estado, this.shop, {
          kind,
          getIds,
          threshold,
          qty,
          goldReserve: () => this.acc.goldReserve,
          isAutomationPaused: () => this.automationPaused,
        }),
      );
    if (a.autoPotion)
      add(
        "item",
        potionIdsResolver(
          this.estado,
          () => this.hunt.activePokemon(),
          () => this.acc.potionId,
        ),
        a.potionRestockThreshold,
        a.potionRestockQty,
      );
    if (a.autoBallRestock)
      add(
        "ball",
        ballIdsResolver(this.estado, a.ballPriority, () => this.acc.ballId),
        a.ballRestockThreshold,
        a.ballRestockQty,
      );
    if (a.autoReviveRestock)
      add(
        "item",
        reviveIdsResolver(this.estado, () => this.acc.reviveId),
        a.reviveRestockThreshold,
        a.reviveRestockQty,
      );
  }
  _set(state: State, msg = "", reason = "") {
    this.state = state;
    log.info(`[${this.acc.name}] ${state} ${msg}`);
    this._alertState(state, reason);
  }
  _alertState(state: State, reason: string) {
    if (state === State.PAUSED_MANUAL) {
      this._cancelDownTimer();
      return;
    }
    if (state === State.ONLINE) {
      this._cancelDownTimer();
      if (this._downAlerted && this._downSince !== null)
        this.notifier.send(this.acc.nick, tx(m.voltou), GREEN, [
          [tx(m.tempoFora), fmtDuration(now() - this._downSince), true],
        ]);
      this._wasOnline = true;
      this._downSince = null;
      this._downAlerted = false;
    } else if (state === State.BLOCKED && !this._wasOnline && !this._downAlerted) {
      this._downAlerted = true;
      this.notifier.send(this.acc.nick, tx(m.bloqueadaAoEntrar), RED, [
        [tx(m.motivo), reason || tx(m.loginBloqueado), false],
      ]);
    } else if (
      this._wasOnline &&
      (state === State.DISCONNECTED || state === State.PAUSED_COOLDOWN || state === State.BLOCKED)
    ) {
      this._downSince ??= now();
      if (this._downAlerted) return;
      if (state === State.DISCONNECTED && config.downAlertDelay() > 0) {
        this._downReason = reason;
        this._downTimer ??= callLater(config.downAlertDelay(), () => this._sendDownAlert());
      } else this._sendDownAlert(reason);
    }
  }
  _cancelDownTimer() {
    this._downTimer?.cancel();
    this._downTimer = null;
  }
  _sendDownAlert(reason = "") {
    this._cancelDownTimer();
    if (!this._downAlerted) {
      this._downAlerted = true;
      this.notifier.send(this.acc.nick, tx(m.caiu), RED, [
        [tx(m.motivo), reason || this._downReason || tx(m.quedaConexao), false],
      ]);
    }
  }
  _hello() {
    return buildHello(this.acc);
  }
  _checkErro(msg: Dict) {
    checkErro(msg);
  }
  _waitWelcome(ws: FrameConnection) {
    return welcomeFrame(ws, ws.kind === "browser" ? Math.max(config.WELCOME_TIMEOUT, 45) : config.WELCOME_TIMEOUT);
  }
  get mode() {
    return this._handoff ? "browser" : this.acc.mode;
  }
  setAutomationPaused(paused: boolean, reason: "manual" | "user-input" = "manual") {
    this._resumeTimer?.cancel();
    this._resumeTimer = null;
    this.automationPaused = paused;
    this.automationReason = paused ? reason : null;
    if (reason === "manual") this.onAutomationPausedChanged?.(this.acc.index, paused);
    if (paused) {
      this.automationGeneration++;
      this._automaticActions.abort();
      this._automaticActions = new AbortController();
      this.pendingHunt = null;
      this._pendingHuntExplicit = false;
      this.balls._corpses.clear();
    }
    this._banner();
  }
  _banner() {
    if (this._activeWs instanceof BrowserFrameConnection)
      this._activeWs.session?.setBanner(
        tx(this.automationPaused ? m.automacaoPausada : m.automacaoAtiva),
        this.automationPaused ? "paused" : "active",
      );
  }
  _onUserInput() {
    if (!this.acc.autoPauseOnInput || this.automationReason === "manual") return;
    if (this.automationPaused && this.automationReason === "user-input") {
      this._resumeTimer?.cancel();
      this._resumeTimer = null;
    } else {
      this.setAutomationPaused(true, "user-input");
    }
    if (this.acc.autoResumeMinutes > 0)
      this._resumeTimer = callLater(this.acc.autoResumeMinutes * 60, () => this.setAutomationPaused(false));
  }
  async openInBrowser() {
    if (!this.browser?.available()) throw new Error(tx(m.navegadorIndisponivel));
    if (this.manualPaused) throw new Error(tx(m.pausadaManual));
    if (this.state === State.BLOCKED) throw new Error(tx(m.contaBloqueada));
    if (this._activeWs instanceof BrowserFrameConnection) {
      this._activeWs.session?.show();
      return;
    }
    if (this.mode === "browser" && this._activeWs === null) {
      if (this.state === State.DISCONNECTED || this.state === State.PAUSED_COOLDOWN) this._wakeEvent.set();
      return;
    }
    this._handoff = true;
    this._switching = true;
    await this._activeWs?.close();
    this._wakeEvent.set();
  }
  async _session(signal: AbortSignal = new AbortController().signal) {
    this._set(State.CONNECTING);
    signal.throwIfAborted();
    const background = new TaskGroup();
    let ws: FrameConnection;
    if (this.mode === "browser") {
      if (!this.browser?.available()) throw new Error(tx(m.navegadorIndisponivel));
      const b = new BrowserFrameConnection();
      b.onUserInput = () => this._onUserInput();
      b.onWindowClosed = () => {
        if (this._handoff) {
          this._handoff = false;
          this._switching = true;
          if(this.automationReason==="user-input") this.setAutomationPaused(false);
        }
      };
      b.attach(
        await this.browser.open(
          {
            profileId: "pokeidle:acc" + this.acc.index,
            url: "https://pokeidle.io/app",
            wsMatch: "pokeidle.io",
            localStorage: {
              sessao: JSON.stringify({ nick: this.acc.nick, token: this.acc.token }),
              "id-dispositivo": this.acc.deviceId,
            },
          },
          b.events(),
        ),
      );
      ws = b;
    } else
      ws = await DirectSocket.connect(this.settings.wsUrl, {
        openTimeout: 20,
        pingInterval: config.PING_INTERVAL,
        pingTimeout: config.PING_TIMEOUT,
        signal,
      });
    const abort = () => {
      void ws.close().catch(() => {});
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      signal.throwIfAborted();
      this._activeWs = ws;
      // Pausada pelo painel enquanto conectava (ainda não havia sessão para fechar): não entra no jogo.
      if (this.manualPaused) return;
      if (ws.kind !== this.mode) return;
      this._switching = false;
      this._set(State.AUTHENTICATING);
      this._banner();
      if (ws.kind === "direct") await ws.send(this._hello());
      const w = await this._waitWelcome(ws);
      if (this.manualPaused) return;
      for (const k of Object.keys(this.estado)) delete this.estado[k];
      Object.assign(this.estado, w.estado ?? {});
      this.hunts.splice(0, this.hunts.length, ...(w.hunts ?? []));
      this.itensNossos = Object.fromEntries(
        (w.itensNossos ?? []).filter((i: Dict) => isDict(i) && "id" in i).map((i: Dict) => [i.id, i]),
      );
      this.tiposBoost = Object.fromEntries(
        (w.tiposBoost ?? []).filter((i: Dict) => i?.chave).map((i: Dict) => [i.chave, i]),
      );
      this.outlandTiers = normalizeTiers(w.outlandTiers);
      this.mercadoCfg = isDict(w.mercado) ? w.mercado : {};
      this.bossesJogaveis = Array.isArray(w.bossesJogaveis) ? w.bossesJogaveis.filter(isDict) : [];
      this.fichaCfg = { potencias: w.potencias, multShinyStats: w.multShinyStats, refino: w.refino, outlandDex: w.outlandDex };
      if (this.sessionStarted === null) {
        this.sessionStarted = now();
        this._saveSession();
      }
      if (isNum(this.estado.servidorAgora)) this.market.noteServerTime(this.estado.servidorAgora);
      this.sessionItems.reset(this.estado);
      this._rareLast = this._rareCounts();
      this.block = null;
      this.lastReason = "";
      this._onlineSince = monotonic();
      this._set(State.ONLINE);
      this.onAuthStatus?.(this.acc.index, "ok", "");
      this.hunt.onWelcome();
      for (const manager of [this.hunt, this.balls, this.shop, this.market, this.pvp]) manager.bind(ws);
      this._centerHealSent = false;
      await this._healOnCenterArrival(); // antes de qualquer hunt.select: quem entra já no Centro sai curado
      if (!this.automationPaused) {
        if (this._savedAutoVoltarHunt && !this.farmPaused && !this.manualPaused) {
          try {
            await this.setAutomation({ autoVoltarHunt: true });
            (this.estado.automation ??= {}).autoVoltarHunt = true;
          } catch { /* A sessão pode ter sido fechada durante o envio. */ }
          this._savedAutoVoltarHunt = null;
        }
        if (this.farmPaused) this._farmPausePendingCenter = true;
        else {
          const slug = this.acc.autoBestHunt
            ? this._pickBestHuntForLevel()?.slug
            : (this.acc.huntSlug ?? (this.isInCenter() ? this._farmResumeSlug : null));
          if (!this.automationPaused && slug && (this.isInCenter() || slug !== this.estado.huntSlug)) {
            await this.hunt.selectHunt(slug);
            this._lastAutoHuntAt = monotonic();
          }
        }
      }
      try {
        await this.onOnline?.(this);
      } catch (e) {
        log.exception("falha ao preparar o chat", e);
      }
      background.spawn("watchdog", (s) => this._frameWatchdog(ws, s));
      background.spawn("status", (s) => this._statusLogger(s));
      background.spawn("inventory", (s) => this._inventoryLogger(s));
      background.spawn("hunt", (s) => this._huntQueueLoop(s));
      background.spawn("safety", (s) => this._safetyLoop(s));
      background.spawn("balls", (s) => this.balls.runForever(s));
      background.spawn("restock", (s) => this._autoRestockLoop(s));
      background.spawn("pvp", (s) => this.pvp.runForever(s, () => Number(this.estado.level || 0)));
      await this._recvLoop(ws);
    } finally {
      this._flushCaptureNotes();
      this._activeWs = null;
      this._automaticActions.abort();
      this._automaticActions = new AbortController();
      background.controller.abort();
      if (ws instanceof BrowserFrameConnection) {
        ws.onUserInput = null;
        ws.onWindowClosed = null;
      }
      this.market.unbind();
      this.pvp.unbind();
      try { await ws.close(); } finally {
        await background.cancelAll();
        signal.removeEventListener("abort", abort);
      }
    }
  }
  async _recvLoop(ws: FrameConnection) {
    this._lastFrame = monotonic();
    for await (const raw of ws.messages()) {
      this._lastFrame = monotonic();
      const msg = _parse(raw);
      this._checkErro(msg);
      if (msg.t === "sessao.renovada" && msg.token) {
        this.acc = { ...this.acc, token: String(msg.token) };
        this.onTokenRenewed?.(this.acc.index, this.acc.token);
        continue;
      }
      if (msg.t === "passe") this._onPass(msg);
      if (String(msg.t ?? "").startsWith("chat")) this.onChat?.(this, msg);
      this._trackShinies(msg);
      this.hunt.handleFrame(msg);
      await this._healOnCenterArrival();
      this.balls.handleFrame(msg);
      this._recordCaptures(msg);
      for (const m of [this.shop, this.market, this.pvp, this.features]) m.handleFrame(msg);
      if (msg.t === "ranking.ficha") this.onFicha?.(this, msg);
      if (msg.t === "pvpMensal") this.onPvpMonth?.(this, msg);
      if (msg.t === "pvpTabela") this.onPvpTable?.(this, msg);
      this._checkServerRares();
      const before = { ...this.sessionItems.gained };
      this.sessionItems.update(this.estado);
      if (Object.keys(before).some((k) => before[k] !== this.sessionItems.gained[k])) {
        this._onRareItems(before);
        this._saveSession();
      }
    }
  }
  async _huntQueueLoop(signal: AbortSignal) {
    let attempts = 0;
    while (!signal.aborted) {
      await sleep(0.25, signal);
      if (this._pauseDisconnectWhenCenter) {
        try {
          await this._checkManualPauseCenter();
        } catch (e) {
          log.debug("[%s] check_manual_pause_center erro: %r", this.acc.name, e);
        }
        attempts = 0;
        continue;
      }
      if (this.automationPaused && !this._pendingHuntExplicit) continue;
      if (this.farmPaused) {
        try {
          await this._checkFarmPause();
        } catch (e) {
          log.debug("[%s] check_farm_pause erro: %r", this.acc.name, e);
        }
        attempts = 0;
        continue;
      }
      const slug = this.pendingHunt;
      if (!slug) {
        attempts = 0;
        continue;
      }
      if (!this.isInCenter() && this.hunt.session?.slug === slug) {
        this.pendingHunt = null;
        this._pendingHuntExplicit = false;
        continue;
      }
      if (this.combatLockMs() || !this.canSend) continue;
      try {
        await this.hunt.selectHunt(slug);
      } catch {
        await sleep(1, signal);
        continue;
      }
      attempts++;
      for (
        let i = 0;
        i < 24 && slug === this.pendingHunt && (this.isInCenter() || this.hunt.session?.slug !== slug);
        i++
      )
        await sleep(0.25, signal);
      if (this.pendingHunt !== slug) attempts = 0;
      else if (attempts >= 4 || (!this.isInCenter() && this.hunt.session?.slug === slug)) {
        this.pendingHunt = null;
        this._pendingHuntExplicit = false;
        attempts = 0;
      }
    }
  }
  async _waitWake(seconds: number | null, signal: AbortSignal) {
    signal.throwIfAborted();
    this._wakeEvent.clear();
    if (seconds === 0) return;
    const timer = seconds === null ? null : callLater(seconds, () => this._wakeEvent.set());
    try {
      await this._wakeEvent.wait(signal);
    } finally {
      timer?.cancel();
      this._wakeEvent.clear();
    }
  }
  async runForever(signal: AbortSignal = new AbortController().signal) {
    try {
      while (!signal.aborted) {
        if (this.manualPaused) {
          this.lastReason = tx(m.pausadaPainel);
          if (this.state !== State.PAUSED_MANUAL)
            this._set(State.PAUSED_MANUAL, "aguardando retomada manual", "");
          while (this.manualPaused) await this._waitWake(null, signal);
          continue;
        }
        this._onlineSince = null;
        this._switching = false;
        this._silentClose = false;
        let delay: number | null = null;
        try {
          await this._session(signal);
          if (this._switching) {
            this._switching = false;
            continue;
          }
          if (!this.manualPaused) {
            this.lastReason = this._silentClose
              ? tx(m.parouResponder)
              : tx(m.encerrou);
            this._silentClose = false;
            this._set(State.DISCONNECTED, "", this.lastReason);
          }
        } catch (e) {
          if (signal.aborted) return;
          if (e instanceof AccountBlocked) {
            this.block = { kind: e.kind, detail: e.detail };
            this.lastReason = e.detail;
            this._set(State.BLOCKED, "", e.detail);
            this.onAuthStatus?.(this.acc.index, e.kind, e.detail);
            while (!signal.aborted) await sleep(3600, signal);
            return;
          }
          if (this.manualPaused || this._switching) {
            this._switching = false;
            continue;
          }
          const external =
            e instanceof ConnectionClosedError &&
            e.code !== null &&
            this.settings.externalLoginCodes.has(e.code);
          if (
            external ||
            e instanceof AuthRejected ||
            (e instanceof InvalidStatusError && [401, 403].includes(e.status))
          ) {
            const other =
              (external && e.code === 4001) ||
              (e instanceof AuthRejected && e.message.includes("login externo"));
            this.lastReason = other
              ? tx(m.loginExterno)
              : tx(m.loginRecusado);
            delay = other ? config.externalLoginWaitS() : config.COOLDOWN_SECONDS;
            const mins = Number((delay / 60).toPrecision(6));
            this._set(State.PAUSED_COOLDOWN, "", this.lastReason + tx(m.novaTentativa, { mins }));
          } else {
            this.lastReason =
              e instanceof NetworkFull
                ? tx(m.redeAtingiu)
                : this._silentClose
                  ? tx(m.parouResponder)
                  : friendlyReason(e);
            this._silentClose = false;
            this._set(State.DISCONNECTED, "", this.lastReason);
            if (e instanceof NetworkFull) delay = NETWORK_FULL_RETRY_S;
          }
        }
        if (!this.manualPaused && !this._switching)
          await this._waitWake(delay ?? this._reconnectDelay(), signal);
      }
    } finally {
      this._cancelDownTimer();
      this._resumeTimer?.cancel();
    }
  }
  async _frameWatchdog(ws: any, signal: AbortSignal = new AbortController().signal): Promise<any> {
    
    while (!signal.aborted) {
      await sleep(config.FRAME_CHECK_S, signal);
      if (truthy(this.isInCenter() || !truthy(this.estado.huntSlug ?? null))) {
        this._lastFrame = monotonic();
        continue;
      }
      const quiet = monotonic() - this._lastFrame;
      if (quiet >= config.FRAME_SILENCE_S) {
        log.warn("[%s] sem frames do jogo há %.0fs (sessão travada); reconectando", this.acc.name, quiet);
        this.lastReason = tx(m.parouResponder);
        this._silentClose = true;
        await ws.close(4000, "sem frames");
        return;
      }
    }
  }
  _onBuyError(kind: string, itemId: number, qty: number, reason: string): void {
    let label:any;
    if (kind === "ball") {
      label = (BALL_NAMES[itemId] ?? null) || tx(m.bola, { id: itemId });
    } else {
      const nos = (this.itensNossos[itemId] ?? null) || {};
      label = nos.name || itemName(itemId) || tx(m.item, { id: itemId });
    }
    const gold = pyInt(this.estado.gold || 0);
    this.hunt._pushLiveEvent("buy_error", { name: label, qty: qty, reason: reason });
    if (this.notifier) {
      this.notifier.send(
        tx(m.erroCompraTitulo, { nick: this.acc.nick }),
        tx(m.erroCompra, { qty, label: String(label) }),
        RED,
        [
          [tx(m.motivo), reason, false],
          [tx(m.goldAtual), `${fmtThousands(gold)}`, true],
        ],
      );
    }
  }
  _onPass(msg: Dict): void {
    const r = msg.resgate ?? null;
    if (isDict(r)) {
      this.passClaim = { degrau: r.degrau ?? null, premios: r.premios || [] };
      this.passClaimSeq += 1;
      log.info("[%s] passe resgatado: dia %s", this.acc.name, r.degrau ?? null);
      if (truthy(this._autoPassClaiming)) {
        this._autoPassClaiming = false;
        if (this.notifier) {
          this.notifier.send(
            this.acc.nick,
            tx(m.passeResgatado, { dia: String(r.degrau ?? null) }),
            GREEN,
          );
        }
      }
    }
  }
  serverNowMs(): number {
    return this.market.serverNowMs();
  }
  /** 'ok' se dá para resgatar agora; senão o motivo ('nivel', 'ja_resgatado'). */
  passStatus(): string {
    if ((this.estado.level || 0) < PASSE_NIVEL_MIN) {
      return "nivel";
    }
    return truthy(podeResgatar(this.estado.passe ?? null, this.serverNowMs())) ? "ok" : "ja_resgatado";
  }
  async claimPass(): Promise<void> {
    if (!this.canSend) {
      throw new Error(tx(m.contaOffline));
    }
    await this._activeWs!.send(JSON.stringify({ t: "passe.resgatar" }));
    log.info("[%s] passe.resgatar enviado", this.acc.name);
  }
  /** O tier de Outland em vigor nesta conta (o escolhido, limitado pelo nível do treinador). */
  outlandTier(): Dict {
    return effectiveTier(this.outlandTiers, this.estado.outlandTier ?? null, this.estado.level ?? null);
  }
  _saveSession(): void {
    this.sessionStore.save(this._sessionKey, this.sessionStarted, this.sessionItems.gained, {
      seen: this.shinies.seen,
      captured: this.shinies.captured,
    });
  }
  _trackShinies(msg: Dict): void {
    let captured:any, seen:any;
    if ((msg.t ?? null) !== "batalha") {
      return;
    }
    for (const event of msg.ev ?? []) {
      [seen, captured] = this.shinies.handle(event);
      if (truthy(seen || captured)) {
        this._saveSession();
        let name = event.nome ?? null;
        if (truthy(!truthy(name) && contains(this.shinies.encounters, event.slot ?? null))) {
          name = this.shinies.encounters.get(event.slot)!.name ?? null;
        }
        if (truthy(captured)) {
          this._queueCaptureNote({ name: name || "Pokémon", shiny: true, level: event.level ?? null, extra: [] });
          continue;
        }
        const label = truthy(name) ? ` **${name}**` : "";
        this.notifier.send(this.acc.nick, tx(m.shinyEncontrou, { label }), GOLD);
      }
    }
  }
  _recordCaptures(msg: Dict): void {
    
    if ((msg.t ?? null) !== "batalha") {
      return;
    }
    const slug =
      (this.hunt.session?.slug ?? null) || this.estado.huntSlug || "";
    for (const ev of msg.ev ?? []) {
      if (ev.k === "capturado" && isDict(ev.pokemon)) {
        this._onCapturado(ev);
        continue;
      }
      if (truthy((ev.k ?? null) !== "bola" || (!truthy(this.onCapture) && !truthy(ev.sucesso ?? null)))) {
        continue;
      }
      const slot = ev.slot ?? null;
      const ls = slot !== null ? (this.hunt.liveSlots[slot] ?? null) : null;
      const enc = slot !== null ? (this.shinies.encounters.get(slot) ?? null) : null;
      let name = (ev.nome || ((ls || {}).name ?? null) || ((enc || {}).name ?? null) || "").trim();
      let pid = (ls || {}).pokeId ?? null;
      const look = (ls || {}).looktype ?? null;
      const level = (ev.level ?? null) !== null ? (ev.level ?? null) : ((ls || {}).level ?? null);
      const hunt = truthy(slug)
        ? (Array.from<any>(this.hunts).filter((x: any) => isDict(x) && (x.slug ?? null) === slug)[0] ?? null)
        : null;
      const species = ((hunt || {}).especies ?? null) || [];
      if (truthy(!truthy(name) && size(species) === 1)) {
        const sp = species[0];
        name = sp.nome ?? null;
        pid = pid || (sp.pokeId ?? null);
      }
      name = name || (slot !== null ? tx(m.selvagem, { slot: String(slot) }) : "Pokémon");
      const shiny = truthy(ev.shiny || ((ls || {}).shiny ?? null));
      if (truthy((ev.sucesso ?? null) && !truthy((ev.shiny ?? null) === true && slot !== null))) {
        if (truthy(shiny || this.notifier.telegramActive) && !this._captureAlreadySent(name)) {
          const extra: Array<[string, string, boolean]> = [];
          if ((ev.ballId ?? null) !== null) {
            const ballId = ev.ballId;
            extra.push([tx(m.pokebola), (BALL_NAMES[ballId] ?? null) || tx(m.bola, { id: ballId }), true]);
          }
          if ((ev.chance ?? null) !== null) extra.push([tx(m.chance), `${pyRound((ev.chance || 0) * 100, 1)}%`, true]);
          if (truthy(slug)) extra.push(["Hunt", ((hunt || {}).nome ?? null) || slug, true]);
          this._queueCaptureNote({ name, shiny, level, extra });
        }
      }
      if (!truthy(this.onCapture)) {
        continue;
      }
      try {
        this.onCapture?.({
          ts: pyInt(now() * 1000),
          account_id: this.acc.index,
          account_nick: this.acc.nick,
          pokemon_name: name,
          poke_id: pid,
          looktype:
            look || (truthy(pid && 1 <= pyInt(pid) && pyInt(pid) <= 1025) ? 60000 + pyInt(pid) : null),
          level: level,
          shiny: shiny,
          ball_id: ev.ballId ?? null,
          success: truthy(ev.sucesso ?? null),
          chance: (ev.chance ?? null) !== null ? pyRound((ev.chance || 0) * 100, 1) : null,
          hunt_slug: slug,
        });
      } catch (err) {
        log.debug("[%s] erro ao gravar histórico de captura", this.acc.name);
      }
    }
  }
  /** Segura a notificação da captura por até 2,5 s esperando o `capturado` com os dados do Pokémon. */
  _queueCaptureNote(note: Omit<CaptureNote, "timer">): void {
    const full = note as CaptureNote;
    full.timer = setTimeout(() => {
      const i = this._captureNotes.indexOf(full);
      if (i === -1) return;
      this._captureNotes.splice(i, 1);
      this._sendBasicCaptureNote(full);
    }, CAPTURE_DETAIL_WAIT_MS);
    this._captureNotes.push(full);
  }
  /** Sem o `capturado`: nível, bola, chance e hunt (o que a bola trouxe). */
  _sendBasicCaptureNote(note: CaptureNote): void {
    const fields: Array<[string, string, boolean]> = [];
    if (note.level !== null && note.level !== undefined) fields.push([tx(m.nivel), String(note.level), true]);
    this._sendCaptureNote(note.name, note.shiny, [...fields, ...note.extra], null);
  }
  /** Envia já o que estiver esperando (fim da sessão): nenhuma captura fica sem aviso. */
  _flushCaptureNotes(): void {
    for (const note of this._captureNotes.splice(0)) {
      clearTimeout(note.timer);
      this._sendBasicCaptureNote(note);
    }
  }
  _captureAlreadySent(name: string): boolean {
    const cutoff = Date.now() - 5000;
    this._captureSent = this._captureSent.filter((x) => x.at >= cutoff);
    const key = name.trim().toLowerCase();
    return this._captureSent.some((x) => x.name === key);
  }
  /** `capturado`: junta os dados do Pokémon (nota, IVs, qualidade...) aos da bola e notifica. */
  _onCapturado(ev: Dict): void {
    const p: Dict = ev.pokemon;
    const name = String(p.nome || "Pokémon").trim();
    const key = name.toLowerCase();
    let idx = this._captureNotes.findIndex((n) => n.name.trim().toLowerCase() === key);
    if (idx === -1 && this._captureNotes.length > 0) idx = 0;
    const note = idx !== -1 ? this._captureNotes.splice(idx, 1)[0]! : null;
    if (note) clearTimeout(note.timer);
    const shiny = truthy(p.shiny) || !!note?.shiny;
    if (!note && !(shiny || this.notifier.telegramActive)) return;
    this._captureSent.push({ name: key, at: Date.now() });
    this._sendCaptureNote(name, shiny, [...captureFields(p, ev), ...(note?.extra ?? [])], captureThumb(p));
  }
  _sendCaptureNote(name: string, shiny: boolean, fields: Array<[string, string, boolean]>, thumb: string | null): void {
    if (shiny) {
      this.notifier.send(this.acc.nick, tx(m.capturouShiny, { name }), GOLD, fields, thumb);
    } else {
      // Captura comum só vai para o Telegram (no Discord seria spam); a Central do app registra todas.
      this.notifier.send(this.acc.nick, tx(m.capturou, { name }), GREEN, fields, { thumbnail: thumb, targets: ["telegram"] });
    }
  }
  _rareCounts(): Record<number,number> {
    let iid:any;
    const skip = new Set(
      Array.from<any>(Object.values(TRACKED) as any[]).flatMap((ids: any) => Array.from<any>(ids)),
    );
    const out: any = {};
    for (let [rawId, qty] of Object.entries(this.estado.items || {}) as Array<[string, any]>) {
      try {
        [iid, qty] = [pyInt(rawId), pyInt(qty)];
      } catch (err) {
        continue;
      }
      if (truthy(iid < 70000 || contains(skip, iid))) {
        continue;
      }
      const nos = (this.itensNossos[iid] ?? null) || {};
      if (truthy((nos.rare ?? null) === false || contains(this._NOT_RARE_CATEGORIES, nos.category ?? null))) {
        continue;
      }
      out[iid] = qty;
    }
    return out;
  }
  _checkServerRares(): void {
    
    if (this._rareLast === null) {
      return;
    }
    const clock = this._rareCounts();
    for (const [iid, qty] of Object.entries(clock) as Array<[string, any]>) {
      const n = qty - (this._rareLast![iid] ?? 0);
      if (n <= 0) {
        continue;
      }
      const nos = (this.itensNossos[iid] ?? null) || {};
      const label = nos.name || itemName(pyInt(iid));
      const key = `i${iid}`;
      ITEM_LABELS[key] = label;
      const total = this.daily ? this.daily.addItem(this.acc.nick, key, n) : n;
      const icon = nos.icon ?? null;
      let thumb = null;
      if (truthy(icon)) {
        thumb = "https://pokeidle.io" + (truthy(String(icon).startsWith("/")) ? icon : `/assets/${icon}`);
      }
      this.notifier.send(
        this.acc.nick,
        tx(m.pegou, { n, label }),
        GOLD,
        [[tx(m.totalDia), String(total), true]],
        thumb,
      );
    }
    this._rareLast = clock;
  }
  /** Avisa no Discord cada item raro novo da sessão, exceto o Boss Token
   * (o usuário pediu para não ser notificado desse, mas ele continua
   * contado no relatório diário normalmente). */
  _onRareItems(before: Record<string,number>): void {
    
    for (const [key, clock] of Object.entries(this.sessionItems.gained) as Array<[string, any]>) {
      const n = clock - (before[key] ?? 0);
      if (n <= 0) {
        continue;
      }
      const total = this.daily ? this.daily.addItem(this.acc.nick, key, n) : n;
      if (key === "boss") {
        continue;
      }
      const label = ITEM_LABELS[key] ?? key;
      this.notifier.send(
        this.acc.nick,
        tx(m.pegou, { n, label }),
        GOLD,
        [[tx(m.totalDia), String(total), true]],
      );
    }
  }
  async _statusLogger(signal: AbortSignal = new AbortController().signal): Promise<any> {
    while (!signal.aborted) {
      await sleep(config.STATUS_LOG_INTERVAL, signal);
      log.info(
        "[%s] %s | capturas=%s falhas=%s | %s",
        this.acc.name,
        this.hunt.statusLine(),
        this.balls.caught,
        this.balls.failed,
        this.inventory.summaryLine(),
      );
    }
  }
  async _inventoryLogger(signal: AbortSignal = new AbortController().signal): Promise<any> {
    while (!signal.aborted) {
      await sleep(config.INVENTORY_LOG_INTERVAL, signal);
      for (const line of this.inventory.fullReport().split("\n")) {
        log.info("[%s] %s", this.acc.name, line);
      }
    }
  }
  async _autoRestockLoop(signal: AbortSignal = new AbortController().signal): Promise<any> {
    while (!signal.aborted) {
      await sleep(config.POTION_CHECK_INTERVAL_S, signal);
      for (const r of this.restockers) {
        await r.checkAndRestock();
      }
    }
  }
  async _safetyLoop(signal: AbortSignal = new AbortController().signal): Promise<any> {
    while (!signal.aborted) {
      await sleep(3.0, signal);
      if (!this.canSend) {
        continue;
      }
      try {
        await this._checkFarmPause();
        await this._checkPotionFallback();
        await this._checkAutoCenter();
        await this._checkAutoHunt();
        await this._checkAutoPass();
        this.automationPaused || (await this.features.checkAutoPrey());
      } catch (e) {
        log.debug("[%s] safety_loop erro ignorado: %r", this.acc.name, e);
      }
    }
  }
  /** Na praça do Centro (não dentro da casa), onde o cliente oficial mostra o botão "Curar" da Enfermeira Joy. */
  isInCenterPlaza(): boolean {
    return this.isInCenter() && !(isDict(this.estado.casa) && this.estado.casa.dentro);
  }
  /**
   * Chegar ao Centro não cura a equipe: o jogo só cura com `centro.curar`. Pede a cura uma vez por visita, seja qual
   * for o caminho até lá (Auto-Centro, botão do painel, Escape Rope, desistência, morte ou já conectar no Centro).
   */
  async _healOnCenterArrival(): Promise<void> {
    if (!this.isInCenterPlaza()) {
      this._centerHealSent = false;
      return;
    }
    if (this._centerHealSent || !this.canSend) return;
    this._centerHealSent = true;
    try {
      await this.hunt.healAtCenter();
    } catch (e) {
      this._centerHealSent = false;
      log.debug("[%s] centro.curar falhou: %r", this.acc.name, e);
    }
  }
  /** True quando o servidor confirma que a conta está no Centro Pokémon (`estado.noCentro` ou `campo.init`). */
  isInCenter(): boolean {
    return !!this.estado.noCentro || this.hunt.campoMap === "centro";
  }
  /** Local atual exato da conta (mesma lógica do cliente oficial `app.js`). */
  currentLocation(): Dict {
    
    const est = this.estado;
    if (truthy(est.noCentro || this.hunt.campoMap === "centro")) {
      return { kind: "center", label: tx(m.centro), detail: null, inCenter: true, inHunt: false };
    }
    if (truthy(isDict(est.casa ?? null) && (est.casa.dentro ?? null))) {
      return { kind: "house", label: tx(m.casa), detail: null, inCenter: false, inHunt: false };
    }
    const boss = isDict(est.boss ?? null) ? (est.boss ?? null) : null;
    const arena = isDict(boss) ? (boss.arena ?? null) : null;
    if (truthy(isDict(arena) && arena)) {
      const detail = arena.nome || (arena.key ?? null);
      return { kind: "boss", label: tx(m.arenaBoss), detail: detail, inCenter: false, inHunt: false };
    }
    if (truthy(est.mistico ?? null)) {
      return { kind: "mythic", label: tx(m.mistico), detail: null, inCenter: false, inHunt: false };
    }
    if (truthy(isDict(est.safari ?? null) && (est.safari.dentro ?? null))) {
      return { kind: "safari", label: tx(m.safari), detail: null, inCenter: false, inHunt: true };
    }
    const slug = est.huntSlug || (this.hunt.session?.slug ?? null);
    if (truthy(slug)) {
      const h = Array.from<any>(this.hunts).filter((x: any) => isDict(x) && (x.slug ?? null) === slug)[0] ?? null;
      const hname =
        (truthy(h) ? (h.nome ?? null) : null) ||
        (truthy(this.hunt.session) ? this.hunt.session!.nome : null) ||
        slug;
      return {
        kind: "hunt",
        label: `Hunt: ${hname}`,
        detail: hname,
        slug: slug,
        inCenter: false,
        inHunt: true,
      };
    }
    return { kind: "idle", label: tx(m.foraHunt), detail: null, inCenter: false, inHunt: false };
  }
  /** Desliga `autoVoltarHunt` no servidor enquanto o farm estiver pausado — evita o jogo devolver
   * a conta para a hunt sozinho após morrer ou curar no Centro Pokémon. */
  async _disableServerAutoReturnHunt(): Promise<void> {
    const auto = this.estado.automation ?? null;
    if (!isDict(auto)) {
      return;
    }
    if (truthy(auto.autoVoltarHunt ?? null)) {
      if (this._savedAutoVoltarHunt === null) {
        this._savedAutoVoltarHunt = true;
      }
      if (this.canSend) {
        await this.setAutomation({ autoVoltarHunt: false });
        auto.autoVoltarHunt = false;
        log.info("[%s] autoVoltarHunt desativado no servidor durante pausa do farm", this.acc.name);
      }
    }
  }
  /** Pausa o farm mantendo a conta ONLINE: desliga `autoVoltarHunt`, envia ao Centro Pokémon e
   * mantém a conta lá até retomar. `force='rope'` usa Escape Rope; `force='forfeit'` usa `centro.desistir`. */
  async setFarmPause(paused: boolean, { force = null }: Dict = {}): Promise<Dict> {
    this.farmPaused = truthy(paused);
    this.onFarmPauseChanged?.(this.acc.index, this.farmPaused);
    if (truthy(this.farmPaused)) {
      const curSlug =
        this.estado.huntSlug || (this.hunt.session?.slug ?? null);
      if (truthy(curSlug)) {
        this._farmResumeSlug = curSlug;
      }
      this.pendingHunt = null;
      this._centerReturnSlug = null;
      await this._disableServerAutoReturnHunt();
      if (truthy(this.isInCenter())) {
        this._farmPausePendingCenter = false;
        log.info("[%s] farm pausado: conta já está no Centro Pokémon", this.acc.name);
        return { ok: true, farmPaused: true, sentCenter: true, queued: false, inCenter: true };
      }
      if (truthy(this.canSend && force === "rope")) {
        const ropes = pyInt(((this.estado.items || {})["70010"] ?? 0) || 0);
        if (ropes <= 0) {
          throw new Error(tx(m.semRope));
        }
        await this.hunt.useEscapeRope();
        this._lastCenterTryAt = monotonic();
        this._farmPausePendingCenter = true;
        this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true, method: "rope" });
        return { ok: true, farmPaused: true, sentCenter: true, queued: false, method: "rope" };
      }
      if (truthy(this.canSend && force === "forfeit")) {
        await this.hunt.forfeitCombat();
        this._lastCenterTryAt = monotonic();
        this._farmPausePendingCenter = true;
        this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true, method: "forfeit" });
        return { ok: true, farmPaused: true, sentCenter: true, queued: false, method: "forfeit" };
      }
      this._farmPausePendingCenter = true;
      if (truthy(this.canSend && this.combatLockMs() === 0)) {
        await this.hunt.goToCenter();
        this._lastCenterTryAt = monotonic();
        this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true });
        log.info("[%s] farm pausado: centro.ir enviado (aguardando confirmação noCentro)", this.acc.name);
        return { ok: true, farmPaused: true, sentCenter: true, queued: false };
      }
      log.info("[%s] farm pausado: aguardando fim do combate para ir ao Centro Pokémon", this.acc.name);
      return { ok: true, farmPaused: true, sentCenter: false, queued: true };
    } else {
      this._farmPausePendingCenter = false;
      if (truthy(this._savedAutoVoltarHunt && this.canSend)) {
        try {
          await this.setAutomation({ autoVoltarHunt: true });
          (this.estado.automation ??= {}).autoVoltarHunt = true;
        } catch { /* A sessão pode ter sido fechada durante o envio. */ }
      }
      this._savedAutoVoltarHunt = null;
      this._lastAutoHuntAt = 0.0;
      let target = null;
      if (truthy(this.acc.autoBestHunt)) {
        const best = this._pickBestHuntForLevel();
        if (truthy(best)) {
          target = best.slug;
        }
      }
      if (!truthy(target)) {
        target = this.acc.huntSlug || this._farmResumeSlug;
      }
      if (truthy(target && this.canSend)) {
        if (this.combatLockMs() > 0) {
          this.queueHunt(target);
        } else {
          await this.hunt.selectHunt(target);
        }
      }
      log.info("[%s] farm retomado (alvo=%s)", this.acc.name, target);
      return { ok: true, farmPaused: false, resumeSlug: target };
    }
  }
  async _checkFarmPause(): Promise<void> {
    if (this.automationPaused) return;
    if (truthy(!truthy(this.farmPaused) || !this.canSend)) {
      return;
    }
    if (truthy(this.isInCenter())) {
      if (truthy(this._farmPausePendingCenter)) {
        this._farmPausePendingCenter = false;
        log.info("[%s] conta confirmada no Centro Pokémon (farm pausado)", this.acc.name);
      }
      return;
    }
    this._farmPausePendingCenter = true;
    await this._disableServerAutoReturnHunt();
    if (this.automationPaused || this.combatLockMs() > 0) return;
    const clock = monotonic();
    if (clock - this._lastCenterTryAt < 1.5) {
      return;
    }
    this._lastCenterTryAt = clock;
    await this.hunt.goToCenter();
    log.info("[%s] combate livre: enviando centro.ir (farm pausado)", this.acc.name);
  }
  _activePokemon(): Dict | null {
    const activeId = this.estado.activeId ?? null;
    if (activeId === null) {
      return null;
    }
    return (
      Array.from<any>(this.estado.pokemons || []).filter(
        (p: any) => isDict(p) && (p.id ?? null) === activeId,
      )[0] ?? null
    );
  }
  /** Registra para qual Pokémon ativo o simulador do painel calculou a melhor hunt. */
  noteSimSlug(slug: string): void {
    const pk = this._activePokemon() || {};
    this._simSlugCtx = truthy(slug) ? [pk.id ?? null, pyInt(pk.level || 0)] : null;
  }
  /** O slug do simulador só vale para o Pokémon (e o nível) com que foi calculado.
   * 
   * Sem painel aberto ninguém recalcula: se o Pokémon ativo trocou ou subiu de nível desde o cálculo,
   * o slug fica obsoleto e a escolha volta para a heurística do servidor (que acompanha o nível do Pokémon). */
  _simSlugIsFresh(): boolean {
    let lvl:any, pid:any;
    const ctx = this._simSlugCtx;
    if (ctx === null) {
      return true;
    }
    const pk = this._activePokemon();
    if (pk === null) {
      return true;
    }
    [pid, lvl] = ctx;
    return (pk.id ?? null) === pid && pyInt(pk.level || 0) <= lvl + SIM_SLUG_MAX_LEVEL_DRIFT;
  }
  /** Escolhe a melhor hunt liberada pelo nível do treinador (respeitando região e prioridade).
   * 
   * Ordem: 1) a #1 do simulador do Mapa, se ainda válida para o Pokémon ativo; 2) heurística local que
   * limita a hunt ao nível do Pokémon ativo (o `nivel` da hunt é o nível dos selvagens), para a troca
   * acompanhar a progressão do Pokémon mesmo sem o painel aberto. */
  _pickBestHuntForLevel(): Dict | null {
    const level = pyInt(this.estado.level || 0);
    const region = (this.acc.autoBestHuntRegion || "all").trim().toLowerCase();
    const priority = (this.acc.autoBestHuntPriority || "xp").trim();
    const huntLevel = (h: Dict) => pyInt(h.nivel || 0);
    let candidates = this.hunts.filter(h => isDict(h) && h.slug && huntLevel(h) <= level &&
      (region === "all" || (regionOfHunt(h) || String(h.regiao || h.area || "")).trim().toLowerCase() === region));
    if (!candidates.length) return null;

    const simSlug = this.acc.autoBestHuntSlug?.trim();
    if (simSlug && this._simSlugIsFresh()) {
      const matched = candidates.find(h => h.slug === simSlug);
      if (matched) return matched;
    }
    if (region === "all" && (priority === "fragmento" || priority === "shiny")) {
      const preferred = candidates.filter(h =>
        ((regionOfHunt(h) || "").toLowerCase() === "outland") === (priority === "fragmento"));
      if (preferred.length) candidates = preferred;
    }
    // Sobe junto com o Pokémon. Se nenhuma hunt couber, escolhe a mais fácil.
    const activeLevel = pyInt(this._activePokemon()?.level || 0);
    if (activeLevel > 0) {
      const within = candidates.filter(h => huntLevel(h) <= activeLevel);
      candidates = within.length ? within : [sorted(candidates,huntLevel)[0]];
    }
    return sorted(candidates,h => {
      const lvl = huntLevel(h), spawns = pyInt(h.totalSpawns || 0);
      if (priority === "shiny") return [spawns,lvl];
      if (priority === "ouro") return [Math.max(1,lvl)*Math.max(1,spawns),lvl,spawns];
      return [lvl,spawns];
    },true)[0];
  }
  async _checkAutoHunt(): Promise<void> {
    if (this.automationPaused) return;
    
    if (truthy(this.farmPaused || this._centerReturnSlug)) {
      return;
    }
    const clock = monotonic();
    if (clock - this._lastAutoHuntAt < 20.0) {
      return;
    }
    const curSlug = truthy(this.isInCenter())
      ? null
      : this.estado.huntSlug || (this.hunt.session?.slug ?? null);
    if (truthy(this.acc.autoBestHunt)) {
      const best = this._pickBestHuntForLevel();
      if (best && best.slug !== curSlug && this.pendingHunt !== best.slug) {
        this._lastAutoHuntAt = clock;
        this.queueHunt(best.slug,true);
        const bname = best.nome || best.slug;
        log.info("[%s] Auto-Hunt: trocando para %s (Nv.%s)", this.acc.name, bname, best.nivel ?? null);
        if (this.notifier) {
          this.notifier.send(
            this.acc.nick,
            tx(m.autoHunt, { nome: String(bname), nivel: String(best.nivel ?? 0) }),
            GREEN,
          );
        }
      }
    } else {
      if (truthy(this.acc.huntSlug)) {
        const target = this.acc.huntSlug;
        if (truthy(target !== curSlug && this.pendingHunt !== target)) {
          if (
            truthy(
              Array.from<any>(this.hunts)
                .map((h: any) => isDict(h) && (h.slug ?? null) === target)
                .some(truthy),
            )
          ) {
            this._lastAutoHuntAt = clock;
            this.queueHunt(target,true);
          }
        }
      }
    }
  }
  async _checkAutoPass(): Promise<void> {
    if (this.automationPaused) return;
    if (truthy(!truthy(this.acc.autoPassClaim) || !this.canSend)) {
      return;
    }
    const clock = monotonic();
    if (clock - this._lastPassClaimAt < 60.0) {
      return;
    }
    if (this.passStatus() !== "ok") {
      return;
    }
    this._lastPassClaimAt = clock;
    this._autoPassClaiming = true;
    await this.claimPass();
    log.info("[%s] Auto-Passe: resgate diário enviado automaticamente", this.acc.name);
  }
  /** Cliente → Servidor: shop.autoColecao (salva critérios de Auto-Coleção e aplica no Depot). */
  async setAutoColecao(regra: Dict): Promise<void> {
    await this.sendFrame({ t: "shop.autoColecao", regra: regra });
    const auto = (this.estado.automation ??= {});
    if (isDict(auto)) {
      auto.autoColecao = regra;
      auto.autoLockShiny = truthy((regra.shiny || {}).on ?? null);
      auto.autoLockNota9 = truthy((regra.nota || {}).on ?? null);
      auto.autoLockNotaMin = (regra.nota || {}).min ?? 3.5;
      auto.autoLockP5 = truthy((regra.pot || {}).on ?? null);
    }
    log.info("[%s] shop.autoColecao enviado: %s", this.acc.name, regra);
  }
  /** Cliente → Servidor: colecao.mover ('colecao' ou 'depot'). */
  async moveCollection(pokemonId: number, target: string): Promise<void> {
    
    const para = target === "colecao" ? "colecao" : "depot";
    const pid = pyInt(pokemonId);
    await this.sendFrame({ t: "colecao.mover", pokemonId: pid, para: para });
    const auto = (this.estado.automation ??= {});
    if (isDict(auto)) {
      let locked = Array.from<any>(auto.pokemonTravado || [])
        .filter((x: any) => isNum(x))
        .map((x: any) => pyInt(x));
      if (para === "colecao") {
        if (!contains(locked, pid)) {
          locked.push(pid);
        }
      } else {
        locked = Array.from<any>(locked).filter((x: any) => x !== pid);
      }
      auto.pokemonTravado = locked;
    }
    log.info("[%s] colecao.mover pokemonId=%s para=%s", this.acc.name, pid, para);
  }
  /** Cliente → Servidor: team.move — põe o Pokémon num slot (0..4) da equipe ou tira da equipe (`slot: null`). */
  async moveTeam(pokemonId: number, slot: number | null): Promise<void> {
    await this.sendFrame({ t: "team.move", pokemonId: pyInt(pokemonId), slot: slot === null ? null : pyInt(slot) });
    log.info("[%s] team.move pokemonId=%s slot=%s enviado", this.acc.name, pokemonId, slot);
  }
  /** Cliente → Servidor: shop.sellPokemon — vende UM Pokémon do Depot ao NPC (irreversível). */
  async sellPokemon(pokemonId: number): Promise<void> {
    await this.sendFrame({ t: "shop.sellPokemon", pokemonId: pyInt(pokemonId) });
    log.info("[%s] shop.sellPokemon pokemonId=%s enviado", this.acc.name, pokemonId);
  }
  /** Cliente → Servidor: team.active (troca qual Pokémon da equipe fica ativo). */
  async setActivePokemon(pokemonId: number): Promise<void> {
    await this.sendFrame({ t: "team.active", pokemonId: pyInt(pokemonId) });
    log.info("[%s] team.active pokemonId=%s enviado", this.acc.name, pokemonId);
  }
  _potionStock(pid: number): number {
    return pyInt(((this.estado.items || {})[String(pid)] ?? 0) || 0);
  }
  async _checkPotionFallback(): Promise<void> {
    if (this.automationPaused) return;
    
    if (!truthy(this.acc.autoPotionFallback)) {
      return;
    }
    if (truthy(this.acc.autoPotion)) {
      const reserve = Math.max(0, pyInt(this.acc.goldReserve || 0));
      if (truthy(reserve === 0 || pyInt(this.estado.gold || 0) > reserve)) {
        return;
      }
    }
    const clock = monotonic();
    if (clock - this._lastPotionFallbackAt < 15.0) {
      return;
    }
    const auto = this.estado.automation || {};
    const curIds = Array.from<any>(auto.potionIds || [])
      .filter((x: any) => contains(KNOWN_POTION_IDS, pyInt(x)))
      .map((x: any) => pyInt(x));
    const curId = truthy(curIds) ? curIds[0] : this.acc.potionId;
    if (truthy(curId !== null && this._potionStock(curId) > 0)) {
      return;
    }
    const nextId =
      Array.from<any>(POTION_FALLBACK_ORDER).filter(
        (pid: any) => pid !== curId && this._potionStock(pid) > 0,
      )[0] ?? null;
    if (nextId === null) {
      return;
    }
    this._lastPotionFallbackAt = clock;
    await this.setAutomation({ potionIds: [nextId] });
    this.acc = { ...this.acc, potionId: nextId };
    const pname = itemName(nextId) || tx(m.pocao, { id: nextId });
    this.hunt._pushLiveEvent("potion", { name: pname, qty: this._potionStock(nextId) });
    log.info(
      "[%s] fallback de poção: trocado para %s (estoque=%d)",
      this.acc.name,
      pname,
      this._potionStock(nextId),
    );
  }
  async _checkAutoCenter(): Promise<void> {
    if (this.automationPaused) return;
    let curSlug:any;
    if (truthy(!truthy(this.acc.autoCenter) || this.farmPaused)) {
      return;
    }
    const pk = this.hunt.activePokemon();
    if (!pk) {
      return;
    }
    const hp = pyInt(pk.hp || 0);
    const maxHp = pyInt(pk.maxHp || 0);
    if (maxHp <= 0) {
      return;
    }
    const hpPct = (hp / maxHp) * 100.0;
    if (truthy(this._centerReturnSlug && hpPct >= 95.0)) {
      const retSlug = this._centerReturnSlug;
      this._centerReturnSlug = null;
      curSlug = truthy(this.hunt.session) ? this.hunt.session!.slug : (this.estado.huntSlug ?? null);
      if (truthy(curSlug !== retSlug && this.combatLockMs() === 0)) {
        await this.hunt.selectHunt(retSlug!);
      }
      return;
    }
    if (truthy(hp <= 0 || hpPct > this.acc.autoCenterHpPct)) {
      return;
    }
    const hasAnyPotion = Array.from<any>(KNOWN_POTION_IDS)
      .map((pid: any) => this._potionStock(pid) > 0)
      .some(truthy);
    const autoOn = truthy((this.estado.automation || {}).autoPotion ?? true);
    if (truthy(hasAnyPotion && autoOn)) {
      return;
    }
    const clock = monotonic();
    if (clock - this._lastAutoCenterAt < 45.0) {
      return;
    }
    if (this.combatLockMs() > 0) {
      return;
    }
    this._lastAutoCenterAt = clock;
    curSlug = truthy(this.hunt.session) ? this.hunt.session!.slug : (this.estado.huntSlug ?? null);
    if (truthy(curSlug)) {
      this._centerReturnSlug = curSlug;
    }
    await this.hunt.goToCenter();
    this.hunt._pushLiveEvent("center", { name: pk.nome ?? null, hpPct: pyRound(hpPct, 1) });
    log.warn("[%s] Auto-Centro acionado: %s com %.0f%% HP sem poções", this.acc.name, pk.nome ?? "?", hpPct);
    if (this.notifier) {
      this.notifier.send(
        this.acc.nick,
        tx(m.autoCentro, { nome: String(pk.nome ?? "Pokémon"), hp: pyRound(hpPct) }),
        GOLD,
      );
    }
  }
  get canSend(): boolean {
    return this.state === State.ONLINE && this._activeWs !== null;
  }
  /** Manda um frame qualquer ao jogo por esta conta (só online). */
  async sendFrame(frame: Dict): Promise<void> {
    if (!this.canSend) {
      throw new Error(tx(m.contaOffline));
    }
    await this._activeWs!.send(JSON.stringify(frame));
  }
  /** auto.set (confirmado em conta real): clona a automação atual inteira, troca só `patch` e envia.
   * Nunca monta o frame do zero: campos que o painel não edita seguem como o jogo os mandou. */
  async setAutomation(patch: Dict): Promise<void> {
    if (!this.canSend) {
      throw new Error(tx(m.contaOffline));
    }
    const current = { ...(this.estado.automation || {}) };
    await this._activeWs!.send(JSON.stringify({ t: "auto.set", ...current, ...patch }));
    log.info(
      "[%s] auto.set %s enviado",
      this.acc.name,
      sorted(Object.keys(patch), (x: any) => x, false),
    );
  }
  /** Quanto falta (ms) para a conta poder trocar de hunt/ir ao Center. `estado.centroLivreEm` é a hora do
   * servidor em que a trava de combate acaba (docs/02); cada hit recebido a reinicia. */
  combatLockMs(): number {
    const freeAt = this.estado.centroLivreEm ?? null;
    if (!isNum(freeAt)) {
      return 0;
    }
    return Math.max(0, pyInt(freeAt) - this.market.serverNowMs());
  }
  /** Zera a sessão (tempo e itens coletados do card). Não mexe na conta, só nas estatísticas do painel. */
  resetSession(): void {
    this.sessionStarted = now();
    for (const k of Object.keys(this.sessionItems.gained)) {
      this.sessionItems.gained[k] = 0;
    }
    this.sessionItems.reset(this.estado);
    this.shinies.seen = 0;
    this.shinies.captured = 0;
    this.balls.caught = 0;
    this.balls.failed = 0;
    this._saveSession();
    log.info("[%s] sessão zerada pelo painel", this.acc.name);
  }
  /** Guarda a hunt desejada: troca sozinha assim que a trava de combate acabar (None cancela). */
  queueHunt(slug: string | null, automatic = false): void {
    this._pendingHuntExplicit = !!slug && !automatic;
    this.pendingHunt = slug;
    log.info("[%s] hunt na fila: %s", this.acc.name, slug);
  }
  /** Roda já a reposição de `kind` ("item" = poção, "ball"), sem esperar o próximo ciclo
   * (usado logo após trocar poção/bola no painel). Só mexe no tipo pedido. */
  async restockNow(kind: string): Promise<void> {
    for (const r of this.restockers) {
      if (r.kind === kind) {
        r._lastTry.clear();
        if (!this.automationPaused) await r.checkAndRestock();
        else {
          const explicit = new AutoRestock(this.acc.name,this.estado,this.shop,{
            kind:r.kind,getIds:r._getIds,threshold:r.threshold,qty:r.qty,goldReserve:r._goldReserve,
          });
          await explicit.checkAndRestock();
          for(const [id,at] of explicit._lastTry) r._lastTry.set(id,at);
        }
      }
    }
  }
  async _finishManualPauseDisconnect(): Promise<void> {
    this._pauseDisconnectWhenCenter = false;
    this._farmPausePendingCenter = false;
    this._pauseAttempts = 0;
    this._handoff = false;
    if (this.automationReason === "user-input") this.setAutomationPaused(false);
    this._cancelDownTimer();
    this.lastReason = tx(m.pausadaCentro);
    const ws = this._activeWs;
    if (ws !== null) {
      try {
        await ws.close(1000, "pausa manual");
      } catch { /* A sessão pode ter sido fechada durante o envio. */ }
    }
    this._set(State.PAUSED_MANUAL, "pausa manual pelo painel", "");
    if (this._wakeEvent !== null) {
      this._wakeEvent.set();
    }
  }
  /** Tenta ir ao Pokécentro sempre que sair do combate até confirmar noCentro, e então desconecta em PAUSED_MANUAL. */
  async _checkManualPauseCenter(): Promise<void> {
    if (!truthy(this._pauseDisconnectWhenCenter)) {
      return;
    }
    if (truthy(this.isInCenter() || !this.canSend)) {
      log.info("[%s] pausa manual: no Pokécentro — desconectando sem reconectar", this.acc.name);
      await this._finishManualPauseDisconnect();
      return;
    }
    await this._disableServerAutoReturnHunt();
    if (this.combatLockMs() > 0) {
      return;
    }
    const clock = monotonic();
    if (truthy(this._pauseAttempts === 0 || clock - this._pauseCenterSentAt >= 2.5)) {
      this._pauseAttempts += 1;
      this._pauseCenterSentAt = clock;
      await this.hunt.goToCenter();
      log.info("[%s] pausa manual: centro.ir enviado (tentativa #%d)", this.acc.name, this._pauseAttempts);
    }
  }
  /** Pausa (vai ao Pokécentro e desconecta sem tentar reconectar) ou retoma a conta. */
  async setManualPause(paused: boolean, { force = null }: Dict = {}): Promise<void> {
    this.manualPaused = truthy(paused);
    this.onManualPauseChanged?.(this.acc.index, this.manualPaused);
    if (truthy(this.manualPaused)) {
      this.farmPaused = false;
      this.onFarmPauseChanged?.(this.acc.index, false);
      this.pendingHunt = null;
      this._centerReturnSlug = null;
      if (truthy(this.canSend && !truthy(this.isInCenter()))) {
        const curSlug =
          this.estado.huntSlug || (this.hunt.session?.slug ?? null);
        if (truthy(curSlug)) {
          this._farmResumeSlug = curSlug;
        }
        await this._disableServerAutoReturnHunt();
        this._pauseDisconnectWhenCenter = true;
        this._farmPausePendingCenter = true;
        this._pauseAttempts = 0;
        this._pauseCenterSentAt = 0.0;
        if (force === "rope") {
          const ropes = pyInt(((this.estado.items || {})["70010"] ?? 0) || 0);
          if (ropes <= 0) {
            throw new Error(tx(m.semRope));
          }
          await this.hunt.useEscapeRope();
          this._pauseAttempts = 1;
          this._pauseCenterSentAt = monotonic();
          this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true, method: "rope" });
        } else {
          if (force === "forfeit") {
            await this.hunt.forfeitCombat();
            this._pauseAttempts = 1;
            this._pauseCenterSentAt = monotonic();
            this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true, method: "forfeit" });
          } else {
            if (this.combatLockMs() === 0) {
              await this.hunt.goToCenter();
              this._pauseAttempts = 1;
              this._pauseCenterSentAt = monotonic();
              this.hunt._pushLiveEvent("center", { name: this.acc.nick, manual: true });
            }
          }
        }
        return;
      }
      await this._finishManualPauseDisconnect();
    } else {
      this._pauseDisconnectWhenCenter = false;
      this._farmPausePendingCenter = false;
      this._pauseAttempts = 0;
      this.farmPaused = false;
      this._lastAutoHuntAt = 0.0;
      this.lastReason = "";
      if (this.state === State.PAUSED_MANUAL) {
        this.state = State.DISCONNECTED;
      }
      if (this._wakeEvent !== null) {
        this._wakeEvent.set();
      }
      if (truthy(this.canSend && this.isInCenter())) {
        let target = null;
        if (truthy(this.acc.autoBestHunt)) {
          const best = this._pickBestHuntForLevel();
          if (truthy(best)) {
            target = best.slug;
          }
        }
        if (!truthy(target)) {
          target = this.acc.huntSlug || this._farmResumeSlug;
        }
        if (truthy(target)) {
          await this.hunt.selectHunt(target);
        }
      }
    }
  }
  /** Caiu uma sessão que estava funcionando (ex.: o jogo reiniciou o servidor): tenta voltar na hora, uma vez.
   * Se essa tentativa falhar (manutenção, servidor fora), nunca chegou a ficar ONLINE: espera RECONNECT_DELAY
   * entre as tentativas seguintes. */
  _reconnectDelay(): number {
    const up = this._onlineSince;
    if (truthy(up !== null && monotonic() - up >= config.MIN_UPTIME_FOR_FAST_RETRY_S)) {
      return 0.0;
    }
    return config.RECONNECT_DELAY;
  }
}
