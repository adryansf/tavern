/**
 * Rotas de gestão do painel: contas, importação, testes e configurações.
 *
 * O login é exigido pelo middleware de auth.ts (cofre destrancado + sessão, ou a UI do desktop).
 * Tokens do jogo NUNCA saem pela API: só dicas mascaradas.
 *
 * Novo no runtime TS:
 *   POST /api/accounts/:id/control      {paused: bool}  pausa/retoma só a automação (a conexão segue)
 *   POST /api/accounts/:id/open-browser                 abre a conta numa janela do navegador (desktop)
 *   /api/login-window usa o BrowserBridge do host (ctx.browser).
 *   options.mode / auto_pause_on_input / auto_resume_minutes nas contas.
 */
import { randomBytes, randomUUID } from "node:crypto";
import {
  createLogger, isDict, json, monotonic, msgs, pyInt, sleep, tx, withTimeout, Res, TimeoutError,
  type BrowserBridge, type BrowserSession, type Dict, type Req, type Router,
} from "@tavern/core";
import * as config from "../config.ts";
import { State, probeAccount } from "../connection.ts";
import { BLUE } from "../notify.ts";
import { TelegramSetupError, telegramBotInfo, telegramFindChats } from "../telegram-setup.ts";
import { DEVICE_ID_RE, DEVICE_SETTING, mask, type Store } from "../store.ts";
import type { AccountManager } from "../manager.ts";
import { F, dumpSet, fieldsSet, opt, pathInt, validateBody, validateQuery, type Schema } from "./validate.ts";

const log = createLogger("admin_api");

const m = msgs({
  tituloLogin: { pt: "Entrar no PokeIdle", en: "Sign in to PokeIdle", es: "Iniciar sesión en PokeIdle" },
  coleDados: { pt: "Cole os dados copiados do jogo.", en: "Paste the data copied from the game.", es: "Pega los datos copiados del juego." },
  formato: {
    pt: "Formato não reconhecido. Use o botão do painel (bookmarklet) ou cole o JSON do hello.",
    en: "Format not recognized. Use the dashboard button (bookmarklet) or paste the hello JSON.",
    es: "Formato no reconocido. Usa el botón del panel (bookmarklet) o pega el JSON del hello.",
  },
  faltouNick: { pt: "Faltou o nick da conta.", en: "The account nick is missing.", es: "Falta el nick de la cuenta." },
  faltouToken: {
    pt: "Faltou o token (ou ele está em formato inválido).",
    en: "The token is missing (or it's in an invalid format).",
    es: "Falta el token (o tiene un formato no válido).",
  },
  deviceInvalido: {
    pt: "O ID do dispositivo tem formato inválido (use letras, números e hífen, 8 a 64 caracteres).",
    en: "The device ID has an invalid format (use letters, numbers and hyphens, 8 to 64 characters).",
    es: "El ID del dispositivo tiene un formato no válido (usa letras, números y guiones, de 8 a 64 caracteres).",
  },
  deviceSubstituido: {
    pt: "O Tavern usa um só ID de dispositivo para todas as contas, como um navegador comum; o ID informado foi trocado por ele.",
    en: "Tavern uses one device ID for all accounts, like a regular browser; the ID you entered was replaced with it.",
    es: "Tavern usa un solo ID de dispositivo para todas las cuentas, como un navegador común; el ID indicado se reemplazó por ese.",
  },
  limite: {
    pt: "Limite de {n} contas atingido. Remova uma conta antes de adicionar outra.",
    en: "Limit of {n} accounts reached. Remove an account before adding another.",
    es: "Límite de {n} cuentas alcanzado. Elimina una cuenta antes de añadir otra.",
  },
  janelaAberta: { pt: "Já existe uma janela de login aberta.", en: "A login window is already open.", es: "Ya hay una ventana de inicio de sesión abierta." },
  loginClosed: {
    pt: "A janela foi fechada antes de entrar na conta.",
    en: "The window was closed before signing in to the account.",
    es: "La ventana se cerró antes de iniciar sesión en la cuenta.",
  },
  loginTimeout: {
    pt: "Tempo esgotado. Abra a janela e entre na conta de novo.",
    en: "Time's up. Open the window and sign in to the account again.",
    es: "Se acabó el tiempo. Abre la ventana e inicia sesión en la cuenta de nuevo.",
  },
  loginOpenFailed: {
    pt: "Não foi possível carregar o jogo no navegador embutido. Verifique a conexão e tente novamente.",
    en: "Couldn't load the game in the built-in browser. Check your connection and try again.",
    es: "No se pudo cargar el juego en el navegador integrado. Revisa la conexión e inténtalo de nuevo.",
  },
  semNavegador: {
    pt: "O navegador embutido não está disponível neste computador.",
    en: "The built-in browser isn't available on this computer.",
    es: "El navegador integrado no está disponible en este equipo.",
  },
  falhaLogin: { pt: "Falha no login.", en: "Sign-in failed.", es: "Error al iniciar sesión." },
  loginExpirou: {
    pt: "O login expirou. Abra a janela do jogo e entre na conta de novo.",
    en: "The sign-in expired. Open the game window and sign in to the account again.",
    es: "El inicio de sesión expiró. Abre la ventana del juego e inicia sesión en la cuenta de nuevo.",
  },
  jaCadastrada: { pt: "A conta {nick} já está cadastrada.", en: "The account {nick} is already added.", es: "La cuenta {nick} ya está registrada." },
  naoEncontrada: { pt: "conta não encontrada", en: "account not found", es: "cuenta no encontrada" },
  tokenInvalido: { pt: "Token em formato inválido.", en: "Token in an invalid format.", es: "Token con formato no válido." },
  deviceFormato: {
    pt: "ID do dispositivo com formato inválido.",
    en: "Device ID in an invalid format.",
    es: "ID del dispositivo con formato no válido.",
  },
  emExecucao: {
    pt: "Conta em execução: {estado}",
    en: "Account running: {estado}",
    es: "Cuenta en ejecución: {estado}",
  },
  online: { pt: "online.", en: "online.", es: "en línea." },
  semContaLigada: { pt: "Conta não encontrada ou desligada.", en: "Account not found or turned off.", es: "Cuenta no encontrada o apagada." },
  wsPrefixo: {
    pt: "A URL do WebSocket deve começar com ws:// ou wss://",
    en: "The WebSocket URL must start with ws:// or wss://",
    es: "La URL del WebSocket debe empezar con ws:// o wss://",
  },
  wsNaoPermitido: {
    pt: "Servidor WebSocket não permitido por segurança (evita vazamento de tokens). Use wss://pokeidle.io.",
    en: "WebSocket server not allowed for security reasons (prevents token leaks). Use wss://pokeidle.io.",
    es: "Servidor WebSocket no permitido por seguridad (evita filtraciones de tokens). Usa wss://pokeidle.io.",
  },
  webhookDiscord: {
    pt: "O webhook deve ser uma URL do Discord (https://discord.com/api/webhooks/...).",
    en: "The webhook must be a Discord URL (https://discord.com/api/webhooks/...).",
    es: "El webhook debe ser una URL de Discord (https://discord.com/api/webhooks/...).",
  },
  tokenTelegram: {
    pt: "O token do bot do Telegram é inválido (formato esperado: 123456789:ABCdef...).",
    en: "The Telegram bot token is invalid (expected format: 123456789:ABCdef...).",
    es: "El token del bot de Telegram no es válido (formato esperado: 123456789:ABCdef...).",
  },
  chatIdTelegram: {
    pt: "O Chat ID do Telegram é inválido (use o ID numérico, ex.: 123456789 ou -100123456789, ou @canal).",
    en: "The Telegram Chat ID is invalid (use the numeric ID, e.g. 123456789 or -100123456789, or @channel).",
    es: "El Chat ID de Telegram no es válido (usa el ID numérico, p. ej.: 123456789 o -100123456789, o @canal).",
  },
  fuso: { pt: "Fuso horário desconhecido: {v}", en: "Unknown time zone: {v}", es: "Zona horaria desconocida: {v}" },
  semWebhook: { pt: "Nenhum webhook do Discord configurado.", en: "No Discord webhook set up.", es: "Ningún webhook de Discord configurado." },
  testeTitulo: { pt: "Teste do painel", en: "Dashboard test", es: "Prueba del panel" },
  testeDiscord: {
    pt: "Webhook do Discord configurado com sucesso. ✅",
    en: "Discord webhook set up successfully. ✅",
    es: "Webhook de Discord configurado correctamente. ✅",
  },
  semTelegram: {
    pt: "Bot do Telegram ou Chat ID não configurado.",
    en: "Telegram bot or Chat ID not set up.",
    es: "Bot de Telegram o Chat ID no configurado.",
  },
  testeTelegram: {
    pt: "Gateway do Telegram configurado com sucesso. ✅",
    en: "Telegram gateway set up successfully. ✅",
    es: "Gateway de Telegram configurado correctamente. ✅",
  },
  semGateway: {
    pt: "Nenhum gateway de notificação (Discord ou Telegram) ativo.",
    en: "No notification gateway (Discord or Telegram) active.",
    es: "Ningún gateway de notificación (Discord o Telegram) activo.",
  },
  testeTodos: {
    pt: "Notificações configuradas com sucesso. ✅",
    en: "Notifications set up successfully. ✅",
    es: "Notificaciones configuradas correctamente. ✅",
  },
  coleTokenBot: {
    pt: "Cole o token do bot que o @BotFather enviou.",
    en: "Paste the bot token that @BotFather sent you.",
    es: "Pega el token del bot que te envió @BotFather.",
  },
  tokenBotFather: {
    pt: "Esse token não parece com o do @BotFather (ex.: 123456789:ABCdef…). Copie de novo.",
    en: "This token doesn't look like a @BotFather one (e.g. 123456789:ABCdef…). Copy it again.",
    es: "Este token no se parece al de @BotFather (p. ej.: 123456789:ABCdef…). Cópialo de nuevo.",
  },
});

export const DISCORD_WEBHOOK_RE = /^https:\/\/(?:canary\.|ptb\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+\/?$/;
export const TELEGRAM_TOKEN_RE = /^\d{5,16}:[A-Za-z0-9_-]{20,64}$/;
export const TELEGRAM_CHAT_ID_RE = /^(?:-?\d{5,20}|@[A-Za-z0-9_]{5,64})$/;
export const TOKEN_RE = /^\S{10,4096}$/;
export const LOGIN_TTL_S = 600; // tempo para concluir o cadastro depois do login na janela

/** Erro de validação: a mensagem vai ao painel como {"error": ...} (400). */
export class ValueError extends Error {}

/**
 * Dependências trocáveis nos testes (ex.: `probeAccount`).
 */
export const deps = {
  probeAccount: probeAccount as (acc: config.AccountConfig, wsUrl: string) => Promise<Dict>,
};

// ----------------------------------------------------------------- janela de login
export const GAME_URL = "https://pokeidle.io/app";
export const POLL_S = 0.8;

/** Falha ao obter a sessão; `reason` é 'closed', 'timeout', 'open_failed' ou 'unavailable'. */
export class LoginError extends Error {
  reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

/** Converte o localStorage lido (`sessao`, `id-dispositivo`) em {nick, token, dispositivo}; null se ainda não logou. */
export function parseSession(sessao: string | null, dispositivo: string | null): Dict | null {
  let sess: unknown;
  try {
    sess = JSON.parse(sessao || "null");
  } catch {
    return null;
  }
  if (!isDict(sess)) return null;
  const nick = String(sess.nick || "").trim();
  const token = String(sess.token || "").trim();
  if (!nick || !token) return null;
  return { nick, token, dispositivo: String(dispositivo || "").trim() };
}

/**
 * Abre o jogo numa janela nova do navegador do desktop (perfil novo, sem sessão injetada) e espera o jogo
 * gravar a sessão no localStorage. Com `deviceId`, o perfil já começa com esse `id-dispositivo`, e o login conta
 * para o mesmo aparelho das outras contas. Devolve {nick, token, dispositivo}; lança LoginError.
 */
export async function runLoginWindow(
  browser: BrowserBridge | null,
  o: { timeout?: number; deviceId?: string } = {},
): Promise<Dict> {
  if (!browser?.available()) throw new LoginError("unavailable");
  const timeout = o.timeout ?? 300;
  let closed = false;
  let session: BrowserSession | null = null;
  const noop = () => {};
  try {
    session = await browser.open(
      {
        profileId: `pokeidle:login-${randomUUID()}`, url: GAME_URL, title: tx(m.tituloLogin), wsMatch: "pokeidle.io", show: true,
        ...(o.deviceId ? { localStorage: { "id-dispositivo": o.deviceId } } : {}),
      },
      {
        onFrameIn: noop, onFrameOut: noop, onSocketOpen: noop, onSocketClose: noop, onUserInput: noop,
        onWindowClosed: () => (closed = true),
      },
    );
  } catch (e) {
    if (closed) throw new LoginError("closed");
    log.warn("falha ao abrir a janela de login", e);
    throw new LoginError("open_failed");
  }
  const deadline = monotonic() + timeout;
  try {
    while (true) {
      if (closed) throw new LoginError("closed");
      if (monotonic() >= deadline) throw new LoginError("timeout");
      await sleep(POLL_S);
      if (closed) throw new LoginError("closed");
      try {
        const found = parseSession(
          await withTimeout(session.readLocalStorage("sessao"), 5),
          await withTimeout(session.readLocalStorage("id-dispositivo"), 5),
        );
        if (found) return found;
      } catch (e) {
        if (!(e instanceof TimeoutError) && closed) throw new LoginError("closed");
        // janela fechando ou página ainda carregando
      }
    }
  } finally {
    await session.close().catch(() => {});
  }
}

/** Trocável nos testes (`loginWindow.run = async () => ({...})`). */
export const loginWindow = {
  available: (browser: BrowserBridge | null): boolean => !!browser?.available(),
  run: (browser: BrowserBridge | null, o: { timeout?: number; deviceId?: string } = {}) =>
    runLoginWindow(browser, o),
};

// ----------------------------------------------------------------- modelos
export const OptionsIn: Schema = {
  hunt_slug: opt(F.str({ maxLength: 64 })),
  auto_catch: opt(F.bool()),
  ball_priority: opt(F.list(F.int())),
  auto_potion: opt(F.bool()),
  potion_id: opt(F.int()),
  potion_restock_threshold: opt(F.int({ ge: 0, le: 100000 })),
  potion_restock_qty: opt(F.int({ ge: 1, le: 100000 })),
  auto_ball_restock: opt(F.bool()),
  ball_id: opt(F.int()),
  ball_restock_threshold: opt(F.int({ ge: 0, le: 100000 })),
  ball_restock_qty: opt(F.int({ ge: 1, le: 100000 })),
  gold_reserve: opt(F.int({ ge: 0, le: 10_000_000_000 })),
  auto_potion_fallback: opt(F.bool()),
  auto_center: opt(F.bool()),
  auto_center_hp_pct: opt(F.int({ ge: 5, le: 80 })),
  auto_best_hunt: opt(F.bool()),
  auto_best_hunt_region: opt(F.str({ maxLength: 32 })),
  auto_best_hunt_priority: opt(F.str({ maxLength: 24 })),
  pvp_auto: opt(F.bool()),
  // novos: modo de transporte e auto-pausa (modo navegador)
  mode: opt(F.literal(["direct", "browser"])),
  auto_pause_on_input: opt(F.bool()),
  auto_resume_minutes: opt(F.int({ ge: 0, le: 1440 })),
};

export const LoginWindowIn: Schema = {
  relogin: opt(F.bool()),
};

export const ImportIn: Schema = {
  login_id: opt(F.str()), // sessão lida pela janela de login (fica só no servidor)
  text: opt(F.str()), // o que o bookmarklet/snippet copiou (ou o JSON do hello)
  nick: opt(F.str()), // alternativa: campos soltos
  token: opt(F.str()),
  device_id: opt(F.str()),
  options: opt(F.model(OptionsIn)),
  skip_test: F.bool({ default: false }), // salvar sem conectar para testar
};

export const AccountPatch: Schema = {
  nick: opt(F.str({ minLength: 1, maxLength: 64 })),
  token: opt(F.str()),
  device_id: opt(F.str()),
  login_id: opt(F.str()), // reautenticação pela janela de login do navegador
  enabled: opt(F.bool()),
  options: opt(F.model(OptionsIn)),
};

export const SettingsIn: Schema = {
  ws_url: opt(F.str({ maxLength: 300 })),
  discord_webhook: opt(F.str({ maxLength: 300 })), // None = manter; "" = limpar
  discord_enabled: opt(F.bool()),
  telegram_bot_token: opt(F.str({ maxLength: 200 })), // None = manter; "" = limpar
  telegram_chat_id: opt(F.str({ maxLength: 64 })), // None = manter; "" = limpar
  telegram_enabled: opt(F.bool()),
  report_hour: opt(F.int({ ge: 0, le: 23 })),
  report_tz: opt(F.str({ maxLength: 64 })),
  alert_sell: opt(F.bool()),
  alert_sell_pct: opt(F.int({ ge: 5, le: 500 })),
  alert_sold: opt(F.bool()),
  external_login_wait_min: opt(F.int({ ge: 1, le: 1440 })), // espera após login em outro lugar
};

export const ControlIn: Schema = { paused: F.bool() };

/** Assistente do Telegram: token novo (ainda não salvo) ou vazio = usa o já salvo. */
export const TelegramProbeIn: Schema = { token: opt(F.str({ maxLength: 200 })) };

// ----------------------------------------------------------------- parser da importação
function jsonLoads(t: string): unknown {
  return JSON.parse(t);
}

/** Extrai nick/token/dispositivo do texto colado. Aceita o JSON do bookmarklet, o frame
 * `hello` do WebSocket, ou um objeto com a chave `sessao` (como no localStorage do jogo). */
export function parseImport(text: string | null): Dict {
  const t = (text || "").trim();
  if (!t) throw new ValueError(tx(m.coleDados));
  let obj: unknown = null;
  try {
    obj = jsonLoads(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a >= 0 && b > a) {
      try {
        obj = jsonLoads(t.slice(a, b + 1));
      } catch {
        obj = null;
      }
    }
  }
  if (!isDict(obj)) {
    throw new ValueError(tx(m.formato));
  }
  const src: Dict = { ...obj };
  let sess: unknown = obj.sessao;
  if (typeof sess === "string") {
    try {
      sess = jsonLoads(sess);
    } catch {
      sess = null;
    }
  }
  if (isDict(sess)) Object.assign(src, sess);
  const device = src.dispositivo || src.device_id || src.deviceId || obj["id-dispositivo"] || "";
  return { nick: String(src.nick || "").trim(), token: String(src.token || "").trim(), device_id: String(device).trim() };
}

export function _validateCreds(nick: string, token: string, deviceId: string): string | null {
  if (!nick || [...nick].length > 64) return tx(m.faltouNick);
  if (!token || !TOKEN_RE.test(token)) return tx(m.faltouToken);
  if (deviceId && !DEVICE_ID_RE.test(deviceId)) {
    return tx(m.deviceInvalido);
  }
  return null;
}

export function _optionsDict(o: Dict | null): Dict {
  if (o === null || o === undefined) return {};
  const d = dumpSet(o);
  if ("hunt_slug" in d && d.hunt_slug === null) d.hunt_slug = "";
  return d;
}

// ----------------------------------------------------------------- rotas
export interface AdminRoutesOptions {
  /** Navegador do desktop (ctx.browser): janela de login e "abrir no navegador". null quando indisponível (ex.: testes). */
  browser?: BrowserBridge | null;
}

export function registerAdminRoutes(router: Router, manager: AccountManager, store: Store,
                                    o: AdminRoutesOptions = {}): void {
  const browser = o.browser ?? null;

  const _public = (row: Dict): Dict => {
    const conn = manager.get(row.id);
    return {
      id: `acc${row.id}`, numericId: row.id, nick: row.nick,
      tokenHint: mask(row.token), deviceHint: mask(row.device_id),
      enabled: row.enabled,
      options: { ...config.OPTION_DEFAULTS, ...row.options },
      tokenStatus: row.token_status, tokenDetail: row.token_detail,
      state: conn ? conn.state : (!row.enabled ? "STOPPED" : "STARTING"),
      lastReason: conn ? conn.lastReason : "",
      blocked: conn ? conn.block : null,
    };
  };

  /** ID de aparelho já em uso pelo app (para a janela de login); vazio antes da primeira conta. */
  const _knownDevice = (): string =>
    store.countAccounts() > 0 || DEVICE_ID_RE.test(store.getSetting(DEVICE_SETTING)) ? store.sharedDeviceId() : "";

  router.get("/api/accounts", () => ({
    max: config.MAX_ACCOUNTS || null,
    accounts: (store.listAccounts() as Dict[]).map(_public),
  }));

  // --- login pela janela do jogo: a sessão lida fica aqui e só um código (login_id) vai ao painel
  const pendingLogins = new Map<string, [Dict, number]>();
  let loginBusy = false;

  router.get("/api/login-window", () => ({ available: loginWindow.available(browser) }));

  const _storeLogin = (found: Dict): string => {
    const t = monotonic();
    for (const [k, [, exp]] of [...pendingLogins]) if (exp < t) pendingLogins.delete(k);
    const loginId = randomBytes(16).toString("base64url");
    pendingLogins.set(loginId, [found, t + LOGIN_TTL_S]);
    return loginId;
  };

  /** Abre o login do jogo neste computador; devolve o nick e um código para cadastrar. */
  router.post("/api/login-window", async (req) => {
    const body = validateBody(req, LoginWindowIn, { optional: true });
    if (!body?.relogin && config.MAX_ACCOUNTS && store.countAccounts() >= config.MAX_ACCOUNTS) {
      return json(409, { error: tx(m.limite, { n: config.MAX_ACCOUNTS }) });
    }
    if (loginBusy) return json(409, { error: tx(m.janelaAberta) });
    loginBusy = true;
    let found: Dict;
    try {
      found = await loginWindow.run(browser, { deviceId: _knownDevice() || undefined });
    } catch (e) {
      if (!(e instanceof LoginError)) throw e;
      const reasonMsg = ({
        closed: m.loginClosed,
        timeout: m.loginTimeout,
        open_failed: m.loginOpenFailed,
        unavailable: m.semNavegador,
      } as Record<string, typeof m.falhaLogin>)[e.reason];
      const msg = tx(reasonMsg ?? m.falhaLogin);
      return json(e.reason === "closed" ? 409 : 400, { error: msg, reason: e.reason });
    } finally {
      loginBusy = false;
    }
    return { ok: true, nick: found.nick, loginId: _storeLogin(found) };
  });

  router.post("/api/accounts/import", async (req) => {
    const body = validateBody(req, ImportIn);
    let creds: Dict;
    try {
      if (body.login_id) {
        const got = pendingLogins.get(body.login_id);
        if (!got || got[1] < monotonic()) throw new ValueError(tx(m.loginExpirou));
        creds = { nick: got[0].nick, token: got[0].token, device_id: got[0].dispositivo };
      } else if (body.text) {
        creds = parseImport(body.text);
      } else {
        creds = { nick: (body.nick || "").trim(), token: (body.token || "").trim(), device_id: (body.device_id || "").trim() };
      }
      const err = _validateCreds(creds.nick, creds.token, creds.device_id);
      if (err) return json(400, { error: err });
    } catch (e) {
      if (e instanceof ValueError) return json(400, { error: e.message });
      throw e;
    }
    if (config.MAX_ACCOUNTS && store.countAccounts() >= config.MAX_ACCOUNTS) {
      return json(409, { error: tx(m.limite, { n: config.MAX_ACCOUNTS }) });
    }
    for (const r of store.listAccounts() as Dict[]) {
      if (r.token === creds.token || String(r.nick).toLowerCase() === creds.nick.toLowerCase()) {
        return json(409, { error: tx(m.jaCadastrada, { nick: r.nick }) });
      }
    }
    // Todas as contas usam o ID de aparelho do app (ver DEVICE_SETTING); o informado só vale para a primeira.
    const given = creds.device_id;
    creds.device_id = store.sharedDeviceId(given);
    const generatedDevice = !given;
    const warnings = given && given !== creds.device_id && !body.login_id ? [tx(m.deviceSubstituido)] : [];
    const opts = _optionsDict(body.options);
    if (body.login_id && opts.mode === undefined) opts.mode = "browser";
    const data: Dict = { ...creds, options: opts, enabled: true };
    let test: Dict | null = null;
    if (!body.skip_test) {
      const probeCfg = config.buildAccountConfig({ ...data, id: 0 });
      test = await deps.probeAccount(probeCfg, manager.settings().wsUrl);
      if (!test.ok) return { ok: false, stage: "test", test };
      if (test.nick) data.nick = test.nick; // o jogo é a fonte da verdade (maiúsculas etc.)
    }
    const accId = manager.add(data);
    pendingLogins.delete(body.login_id || "");
    return {
      ok: true, account: _public(store.getAccount(accId)!), test,
      generatedDevice, warnings,
    };
  });

  router.patch("/api/accounts/:acc_id", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, AccountPatch);
    const row = store.getAccount(accId);
    if (row === null) return json(404, { error: tx(m.naoEncontrada) });
    const changes: Dict = {};
    const sent = fieldsSet(body);
    let consumedLoginId = "";
    if (sent.has("login_id") && body.login_id) {
      const got = pendingLogins.get(body.login_id);
      if (!got || got[1] < monotonic()) {
        return json(400, { error: tx(m.loginExpirou) });
      }
      changes.token = got[0].token; // o ID de aparelho segue o do app: o relogin não o troca
      consumedLoginId = body.login_id;
    }
    if (sent.has("nick") && body.nick !== null) changes.nick = body.nick.trim();
    if (sent.has("token") && body.token) {
      if (!TOKEN_RE.test(body.token.trim())) return json(400, { error: tx(m.tokenInvalido) });
      changes.token = body.token.trim();
    }
    if (sent.has("device_id") && body.device_id) {
      if (!DEVICE_ID_RE.test(body.device_id.trim())) return json(400, { error: tx(m.deviceFormato) });
      changes.device_id = body.device_id.trim();
    }
    if (sent.has("enabled") && body.enabled !== null) changes.enabled = body.enabled;
    if (sent.has("options")) changes.options = _optionsDict(body.options);
    await manager.update(accId, changes, { resetAutomation: Boolean(consumedLoginId) });
    if (consumedLoginId) pendingLogins.delete(consumedLoginId);
    return { ok: true, account: _public(store.getAccount(accId)!) };
  });

  router.delete("/api/accounts/:acc_id", async (req) => {
    const accId = pathInt(req, "acc_id");
    if (!(await manager.remove(accId))) return json(404, { error: tx(m.naoEncontrada) });
    return { ok: true };
  });

  router.post("/api/accounts/:acc_id/restart", async (req) => {
    const accId = pathInt(req, "acc_id");
    if (!(await manager.restart(accId))) return json(404, { error: tx(m.naoEncontrada) });
    return { ok: true, account: _public(store.getAccount(accId)!) };
  });

  /** Conecta de verdade com o token. Em conta ligada, não testa (derrubaria o próprio bot): devolve o estado atual. */
  router.post("/api/accounts/:acc_id/test", async (req) => {
    const accId = pathInt(req, "acc_id");
    const row = store.getAccount(accId);
    if (row === null) return json(404, { error: tx(m.naoEncontrada) });
    const conn = manager.get(accId);
    if (conn) {
      const ok = conn.state === State.ONLINE;
      return { ok, kind: "running", detail: tx(m.emExecucao, { estado: ok ? tx(m.online) : (conn.lastReason || conn.state) }), live: true };
    }
    const res = await deps.probeAccount(config.buildAccountConfig(row), manager.settings().wsUrl);
    store.setTokenStatus(accId, res.ok ? "ok" : res.kind, res.detail ?? "");
    return res;
  });

  // ---------------------------------------------------------- novo: portão de automação e modo navegador
  /** Pausa/retoma só a automação da conta (frames, stats e notificações seguem). */
  // (POST /api/accounts/:id/automation é a rota antiga do actions-api: liga/desliga automações do jogo.)
  router.post("/api/accounts/:acc_id/control", async (req) => {
    const accId = pathInt(req, "acc_id");
    const body = validateBody(req, ControlIn);
    const conn = manager.get(accId);
    if (!conn) return json(404, { error: tx(m.semContaLigada) });
    conn.setAutomationPaused(body.paused, "manual");
    if (!body.paused && conn.manualPaused) {
      await conn.setManualPause(false);
    }
    return { ok: true };
  });

  /** Fecha o socket direto e reconecta a conta numa janela do navegador (volta ao direto quando a janela fecha). */
  router.post("/api/accounts/:acc_id/open-browser", async (req) => {
    const accId = pathInt(req, "acc_id");
    const conn = manager.get(accId);
    if (!conn) return json(404, { error: tx(m.semContaLigada) });
    if (!browser?.available()) {
      return json(400, { error: tx(m.semNavegador), reason: "unavailable" });
    }
    try {
      await conn.openInBrowser();
    } catch (e) {
      if (e instanceof Error && e.name !== "AbortError") return json(409, { error: e.message });
      throw e;
    }
    return { ok: true, mode: conn.mode };
  });

  // ---------------------------------------------------------- configurações globais
  const _settingsPublic = (): Dict => {
    const s: Dict = { ...store.allSettings() };
    const hook = s.discord_webhook;
    delete s.discord_webhook;
    const tgTok = s.telegram_bot_token;
    delete s.telegram_bot_token;
    const tgChat = s.telegram_chat_id ?? "";
    const discordOn = s.discord_enabled !== "0";
    const telegramOn = s.telegram_enabled !== "0";
    const hasWebhook = !!hook;
    const hasTelegram = !!(tgTok && tgChat);
    return {
      ...s,
      report_hour: pyInt(s.report_hour || 0),
      system_tz: config.systemTimeZone(), // "" em report_tz = segue este
      hasWebhook,
      discord_enabled: discordOn,
      webhookHint: mask(hook, 6),
      hasTelegram,
      telegram_enabled: telegramOn,
      telegramTokenHint: mask(tgTok, 4),
      telegram_chat_id: tgChat,
      hasNotifier: (hasWebhook && discordOn) || (hasTelegram && telegramOn),
      alert_sell: s.alert_sell === "1",
      alert_sold: s.alert_sold === "1",
      alert_sell_pct: pyInt(s.alert_sell_pct || 30),
      external_login_wait_min: pyInt(s.external_login_wait_min || 5),
      defaultWsUrl: config.DEFAULT_WS_URL,
    };
  };

  router.get("/api/settings", () => _settingsPublic());

  router.put("/api/settings", async (req) => {
    const body = validateBody(req, SettingsIn);
    const sent = fieldsSet(body);
    const has = (k: string) => sent.has(k) && body[k] !== null;
    if (has("ws_url")) {
      const v = body.ws_url.trim() || config.DEFAULT_WS_URL;
      if (!(v.startsWith("ws://") || v.startsWith("wss://"))) {
        return json(400, { error: tx(m.wsPrefixo) });
      }
      if (!config.isAllowedWsUrl(v)) {
        return json(400, {
          error: tx(m.wsNaoPermitido),
        });
      }
      store.setSetting("ws_url", v);
    }
    if (has("discord_webhook")) {
      const v = body.discord_webhook.trim();
      if (v && !DISCORD_WEBHOOK_RE.test(v)) {
        return json(400, { error: tx(m.webhookDiscord) });
      }
      store.setSetting("discord_webhook", v);
    }
    if (has("discord_enabled")) store.setSetting("discord_enabled", body.discord_enabled ? "1" : "0");
    if (has("telegram_bot_token")) {
      const v = body.telegram_bot_token.trim();
      if (v && !TELEGRAM_TOKEN_RE.test(v)) {
        return json(400, { error: tx(m.tokenTelegram) });
      }
      store.setSetting("telegram_bot_token", v);
    }
    if (has("telegram_chat_id")) {
      const v = body.telegram_chat_id.trim();
      if (v && !TELEGRAM_CHAT_ID_RE.test(v)) {
        return json(400, {
          error: tx(m.chatIdTelegram),
        });
      }
      store.setSetting("telegram_chat_id", v);
    }
    if (has("telegram_enabled")) store.setSetting("telegram_enabled", body.telegram_enabled ? "1" : "0");
    if (has("report_hour")) store.setSetting("report_hour", String(body.report_hour));
    if (has("report_tz")) {
      // Vazio = segue o fuso do sistema (mesmo se ele mudar depois, por exemplo numa viagem).
      const v = body.report_tz.trim();
      if (v) {
        try {
          new Intl.DateTimeFormat("en-US", { timeZone: v });
        } catch {
          return json(400, { error: tx(m.fuso, { v }) });
        }
      }
      store.setSetting("report_tz", v);
    }
    if (has("alert_sell")) store.setSetting("alert_sell", body.alert_sell ? "1" : "0");
    if (has("alert_sold")) store.setSetting("alert_sold", body.alert_sold ? "1" : "0");
    if (has("external_login_wait_min")) store.setSetting("external_login_wait_min", String(body.external_login_wait_min));
    if (has("alert_sell_pct")) store.setSetting("alert_sell_pct", String(body.alert_sell_pct));
    await manager.applyGlobalSettings();
    return _settingsPublic();
  });

  router.post("/api/settings/test-webhook", (req) => {
    const q = validateQuery(req, { gateway: opt(F.str()) });
    const gw = (q.gateway || "all").trim().toLowerCase();
    const n = manager.notifier;
    if (gw === "discord") {
      if (!n.discordConfigured) return json(400, { error: tx(m.semWebhook) });
      n.send(tx(m.testeTitulo), tx(m.testeDiscord), BLUE, null, null, { targets: new Set(["discord"]) });
      return { ok: true, gateway: "discord" };
    }
    if (gw === "telegram") {
      if (!n.telegramConfigured) return json(400, { error: tx(m.semTelegram) });
      n.send(tx(m.testeTitulo), tx(m.testeTelegram), BLUE, null, null, { targets: new Set(["telegram"]) });
      return { ok: true, gateway: "telegram" };
    }
    if (!n.enabled) return json(400, { error: tx(m.semGateway) });
    n.send(tx(m.testeTitulo), tx(m.testeTodos), BLUE);
    return { ok: true, gateway: "all" };
  });

  // ---------------------------------------------------------- assistente do Telegram
  // Valida o token e descobre a conversa sozinho; o Chat ID escolhido é salvo depois pelo PUT /api/settings.
  const _tgToken = (req: Req): string | Res => {
    const body = validateBody(req, TelegramProbeIn, { optional: true });
    const token = (body?.token ?? "").trim() || store.getSetting("telegram_bot_token").trim();
    if (!token) return json(400, { error: tx(m.coleTokenBot) });
    if (!TELEGRAM_TOKEN_RE.test(token)) {
      return json(400, { error: tx(m.tokenBotFather) });
    }
    return token;
  };
  const _tgRun = async <T>(fn: () => Promise<T>): Promise<T | Res> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof TelegramSetupError) return json(400, { error: e.message });
      throw e;
    }
  };

  router.post("/api/settings/telegram/bot", async (req) => {
    const token = _tgToken(req);
    if (typeof token !== "string") return token;
    return _tgRun(async () => ({ bot: await telegramBotInfo(token) }));
  });

  router.post("/api/settings/telegram/chats", async (req) => {
    const token = _tgToken(req);
    if (typeof token !== "string") return token;
    return _tgRun(async () => ({ chats: await telegramFindChats(token) }));
  });

  // ---------------------------------------------------------- Central de Notificações do site
  router.get("/api/notifications", (req) => {
    const q = validateQuery(req, { limit: F.int({ default: 80 }) });
    return store.listNotifications(q.limit);
  });

  router.post("/api/notifications/read", (req) => {
    let notifId: number | null = null;
    try {
      const body = req.body;
      if (isDict(body) && body.id !== null && body.id !== undefined) notifId = pyInt(body.id);
    } catch {
      /* corpo inválido: marca todas */
    }
    store.markNotificationsRead(notifId);
    return { ok: true };
  });

  router.delete("/api/notifications", () => {
    store.clearNotifications();
    return { ok: true };
  });
}
