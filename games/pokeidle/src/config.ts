/**
 * Configuração: modelos de conta e leitura de variáveis de ambiente.
 *
 * As contas e as configurações do painel vivem no banco (store.ts). As variáveis de
 * ambiente só ajustam limites de comportamento (ex.: DOWN_ALERT_DELAY_S).
 */
import { pyFloat, pyInt, type Dict } from "@tavern/core";

export const MAX_ACCOUNTS = 4; // limite máximo de contas no PokéIdle
export const DEFAULT_WS_URL = "wss://pokeidle.io";

/** Fuso de reserva quando o sistema não informa um fuso válido. */
export const FALLBACK_TZ = "America/Sao_Paulo";

/**
 * Fuso do sistema operacional (IANA, ex.: "Europe/Lisbon"). É o padrão do relatório diário e do dia do orçamento das
 * regras do mercado enquanto a pessoa não escolhe outro: quem usa o app fora do Brasil não fica no horário de Brasília.
 */
export function systemTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz) {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return tz;
    }
  } catch {
    /* fuso inválido ou ausente */
  }
  return FALLBACK_TZ;
}
export const ALLOWED_WS_HOSTS: ReadonlySet<string> = new Set(["pokeidle.io", "www.pokeidle.io"]);

/**
 * Valida se a URL do WebSocket aponta para um host oficial do jogo.
 * Impede que alguém autenticado no painel troque o ws_url via API para capturar os tokens no handshake hello.
 */
export function isAllowedWsUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL((url || "").trim());
  } catch {
    return false;
  }
  if ((u.protocol !== "ws:" && u.protocol !== "wss:") || !u.hostname) {
    return false;
  }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== "wss:") {
    return false;
  }
  return ALLOWED_WS_HOSTS.has(host) || host.endsWith(".pokeidle.io");
}

// Parâmetros de protocolo (spec do protocolo + requisitos do usuário)
export const WELCOME_TIMEOUT = 15; // s esperando 'welcome' após 'hello'
export const PING_INTERVAL = 30; // s entre pings
export const PING_TIMEOUT = 90; // s sem resposta -> conexão considerada morta
export const FRAME_SILENCE_S = 150; // s sem NENHUM frame do jogo com hunt ativa -> sessão travada: reconecta
export const FRAME_CHECK_S = 15; // s entre verificações do vigia de frames
export const EXTERNAL_LOGIN_WAIT_MIN = 5; // min de espera antes de reconectar uma conta aberta em outro lugar (configurável no painel)
export const DOWN_ALERT_DELAY_S = 120; // s: queda que volta antes disso não avisa no Discord (o jogo reinicia o servidor várias vezes por dia)
export const COOLDOWN_SECONDS = 300; // PAUSED_COOLDOWN (5 min)
export const RECONNECT_DELAY = 10; // s entre tentativas quando o servidor não responde (manutenção, rede fora)
export const MIN_UPTIME_FOR_FAST_RETRY_S = 5; // sessão que durou isso ou mais e caiu: 1ª nova tentativa é imediata
export const STATUS_LOG_INTERVAL = 30; // s entre linhas de status da hunt (Pokémon/HP/XP-h/Gold-h)
export const INVENTORY_LOG_INTERVAL = 300; // s entre relatórios detalhados de inventário (5 min)

// spec do protocolo: janela de captura do cadáver (~30s) e cooldown
// mínimo entre ball.throw (1200ms); aplicamos uma margem de segurança.
export const CORPSE_WINDOW_S = 30;
export const BALL_THROW_COOLDOWN_S = 1.3;
export const DEFAULT_BALL_PRIORITY: readonly number[] = [1, 2, 3, 4]; // preferência local; doc não define prioridade

// spec do protocolo: restock de poção equipada (heldItemId do Pokémon ativo)
// Compra QTY unidades sempre que o estoque ficar ABAIXO de THRESHOLD (Potion e Ball equipadas).
export const DEFAULT_POTION_RESTOCK_THRESHOLD = 10;
export const DEFAULT_POTION_RESTOCK_QTY = 100;
export const DEFAULT_BALL_RESTOCK_THRESHOLD = 10;
export const DEFAULT_BALL_RESTOCK_QTY = 100;
export const DEFAULT_REVIVE_RESTOCK_THRESHOLD = 5;
export const DEFAULT_REVIVE_RESTOCK_QTY = 20;
export const POTION_CHECK_INTERVAL_S = 5; // intervalo do check de reposição (Potion e Ball)

export type AccountMode = "direct" | "browser";

export interface AccountConfig {
  index: number;
  nick: string;
  token: string;
  deviceId: string;
  name: string;
  huntSlug: string | null; // opcional; se definido, seleciona essa hunt ao conectar
  autoCatch: boolean; // captura automática (ball.throw) em cadáveres válidos
  ballPriority: number[]; // ordem de preferência de ballId
  autoPotion: boolean; // reposição automática de Potion (desativada por padrão)
  potionId: number | null; // qual Potion repor; null = fallback por heldItemId
  potionRestockThreshold: number;
  potionRestockQty: number;
  autoBallRestock: boolean; // reposição automática da Ball equipada (desativada por padrão)
  ballId: number | null; // qual Ball repor; null = automation.ballIds do jogo
  ballRestockThreshold: number;
  ballRestockQty: number;
  autoReviveRestock: boolean; // reposição automática de Revive (desativada por padrão)
  reviveId: number | null; // 205 (Revive) ou 206 (Max Revive); null = automation.reviveIds[0] ou 205
  reviveRestockThreshold: number;
  reviveRestockQty: number;
  goldReserve: number; // piso de ouro: não compra poção/bola/revive se o gold estiver <= este valor
  autoPotionFallback: boolean; // se a poção equipada zerar, troca para a próxima disponível na mochila
  autoCenter: boolean; // emergência: HP baixo sem poções -> vai ao Centro Pokémon
  autoCenterHpPct: number; // limiar de HP (%) para acionar o Auto-Centro de emergência
  autoBestHunt: boolean; // troca automaticamente para a melhor hunt liberada ao subir de nível
  autoBestHuntRegion: string; // filtro de região para auto_best_hunt ("all", "kanto", "outland", ...)
  autoBestHuntPriority: string; // prioridade: "xp", "xpTreinador", "ouro", "shiny", "fragmento"
  autoBestHuntSlug: string | null; // slug calculado pelo simulador do Mapa para a prioridade/região atual
  autoPassClaim: boolean; // resgata automaticamente o Passe de Batalha quando disponível
  pvpAuto: boolean; // entra sozinho na fila do PVP ranqueado
  autoPrey: boolean; // Prey diário: roletada grátis + escolha da espécie da hunt (opt-in)
  mode: AccountMode; // "direct" (WebSocket direto) ou "browser" (janela Chromium)
  autoPauseOnInput: boolean; // browser mode: pausa automação ao detectar input do usuário
  autoResumeMinutes: number; // browser mode: retoma após N minutos sem input (0 = nunca)
}

export interface Settings {
  wsUrl: string;
  externalLoginCodes: ReadonlySet<number>;
  accounts: AccountConfig[];
}

// Opções por conta (guardadas no banco como JSON) e seus padrões.
export const OPTION_DEFAULTS: Dict = {
  hunt_slug: "",
  auto_catch: true,
  ball_priority: [...DEFAULT_BALL_PRIORITY],
  auto_potion: false,
  potion_id: null,
  potion_restock_threshold: DEFAULT_POTION_RESTOCK_THRESHOLD,
  potion_restock_qty: DEFAULT_POTION_RESTOCK_QTY,
  auto_ball_restock: false,
  ball_id: null,
  ball_restock_threshold: DEFAULT_BALL_RESTOCK_THRESHOLD,
  ball_restock_qty: DEFAULT_BALL_RESTOCK_QTY,
  auto_revive_restock: false,
  revive_id: null,
  revive_restock_threshold: DEFAULT_REVIVE_RESTOCK_THRESHOLD,
  revive_restock_qty: DEFAULT_REVIVE_RESTOCK_QTY,
  gold_reserve: 0,
  auto_potion_fallback: true,
  auto_center: true,
  auto_center_hp_pct: 20,
  auto_best_hunt: false,
  auto_best_hunt_region: "all",
  auto_best_hunt_priority: "xp",
  auto_best_hunt_slug: "",
  auto_pass_claim: false,
  pvp_auto: false,
  auto_prey: false,
  mode: "direct",
  auto_pause_on_input: true,
  auto_resume_minutes: 5,
};

/** Monta o AccountConfig de runtime a partir de um dict de conta (formato do store). */
export function buildAccountConfig(d: Dict): AccountConfig {
  const o: Dict = { ...OPTION_DEFAULTS, ...(d.options || {}) };
  let prio = o.ball_priority;
  if (typeof prio === "string") {
    prio = prio.split(",").filter((x: string) => x.trim() !== "");
  }
  const ballPriority = Array.isArray(prio) ? prio.map((x: unknown) => pyInt(x)) : [];
  const index = pyInt(d.id);
  const nick = String(d.nick);
  const modeRaw = String(o.mode ?? "direct").trim().toLowerCase();
  const mode: AccountMode = modeRaw === "browser" ? "browser" : "direct";
  const autoPauseOnInput = o.auto_pause_on_input !== undefined ? Boolean(o.auto_pause_on_input) : true;
  const autoResumeRaw = o.auto_resume_minutes;
  const autoResumeMinutes =
    autoResumeRaw === null || autoResumeRaw === undefined || autoResumeRaw === ""
      ? 5
      : Math.max(0, pyInt(autoResumeRaw, 5));

  return {
    index,
    nick,
    token: String(d.token),
    deviceId: String(d.device_id ?? d.deviceId ?? ""),
    name: `ACC${index}:${nick}`,
    huntSlug: o.hunt_slug || null,
    autoCatch: Boolean(o.auto_catch),
    ballPriority: ballPriority.length > 0 ? ballPriority : [...DEFAULT_BALL_PRIORITY],
    autoPotion: Boolean(o.auto_potion),
    potionId: o.potion_id !== null && o.potion_id !== undefined && o.potion_id !== "" ? pyInt(o.potion_id) : null,
    potionRestockThreshold: pyInt(o.potion_restock_threshold),
    potionRestockQty: pyInt(o.potion_restock_qty),
    autoBallRestock: Boolean(o.auto_ball_restock),
    ballId: o.ball_id !== null && o.ball_id !== undefined && o.ball_id !== "" ? pyInt(o.ball_id) : null,
    ballRestockThreshold: pyInt(o.ball_restock_threshold),
    ballRestockQty: pyInt(o.ball_restock_qty),
    autoReviveRestock: Boolean(o.auto_revive_restock ?? false),
    reviveId: o.revive_id !== null && o.revive_id !== undefined && o.revive_id !== "" ? pyInt(o.revive_id) : null,
    reviveRestockThreshold: pyInt(o.revive_restock_threshold ?? DEFAULT_REVIVE_RESTOCK_THRESHOLD),
    reviveRestockQty: pyInt(o.revive_restock_qty ?? DEFAULT_REVIVE_RESTOCK_QTY),
    goldReserve: Math.max(0, pyInt(o.gold_reserve || 0)),
    autoPotionFallback: Boolean(o.auto_potion_fallback ?? true),
    autoCenter: Boolean(o.auto_center ?? true),
    autoCenterHpPct: Math.min(Math.max(pyInt(o.auto_center_hp_pct || 20), 5), 80),
    autoBestHunt: Boolean(o.auto_best_hunt ?? false),
    autoBestHuntRegion: String(o.auto_best_hunt_region || "all").trim().toLowerCase() || "all",
    autoBestHuntPriority: String(o.auto_best_hunt_priority || "xp").trim() || "xp",
    autoBestHuntSlug: String(o.auto_best_hunt_slug || "").trim() || null,
    autoPassClaim: Boolean(o.auto_pass_claim ?? false),
    pvpAuto: Boolean(o.pvp_auto),
    autoPrey: Boolean(o.auto_prey ?? false),
    mode,
    autoPauseOnInput,
    autoResumeMinutes,
  };
}

/** Códigos de fechamento do WebSocket que indicam a conta aberta em outro lugar. */
export const EXTERNAL_LOGIN_CLOSE_CODES: ReadonlySet<number> = new Set([4001, 4003, 1008]);

/** Segundos fora antes de avisar 'Caiu' no Discord. */
export function downAlertDelay(): number {
  return DOWN_ALERT_DELAY_S;
}

let _externalLoginWaitMin = Number(EXTERNAL_LOGIN_WAIT_MIN);

/** Define (em minutos) quanto esperar antes de reconectar uma conta aberta em outro lugar. Valor inválido = padrão. */
export function setExternalLoginWaitMin(minutes: unknown): void {
  let v: number;
  try {
    v = pyFloat(minutes);
    if (!Number.isFinite(v)) v = EXTERNAL_LOGIN_WAIT_MIN;
  } catch {
    v = EXTERNAL_LOGIN_WAIT_MIN;
  }
  _externalLoginWaitMin = Math.min(Math.max(v, 1.0), 1440.0);
}

export function externalLoginWaitS(): number {
  return _externalLoginWaitMin * 60;
}
