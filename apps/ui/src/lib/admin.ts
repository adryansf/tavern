import { msgs, tr } from "@/lib/i18n";

const m = msgs({
  cofreBloqueado: { pt: "Cofre bloqueado", en: "Vault locked", es: "Bóveda bloqueada" },
  dadosInvalidos: { pt: "Dados inválidos", en: "Invalid data", es: "Datos no válidos" },
});

/** Erro de autenticação: a chave do painel falta ou está errada. */
export class AuthError extends Error {}

/**
 * Cofre trancado (o núcleo respondeu 423): avisa quem precisa voltar para a tela da senha (AuthGate). Sem isto, as
 * telas que engolem o erro ficam paradas mostrando dados velhos, sem pedir a senha.
 */
const lockedListeners = new Set<() => void>();
export function onVaultLocked(cb: () => void): () => void {
  lockedListeners.add(cb);
  return () => lockedListeners.delete(cb);
}
export function notifyVaultLocked(): void {
  for (const cb of [...lockedListeners]) {
    try {
      cb();
    } catch {
      /* um ouvinte quebrado não impede os outros */
    }
  }
}

export interface AccountOptions {
  hunt_slug: string;
  auto_catch: boolean;
  ball_priority: number[];
  auto_potion: boolean;
  potion_id: number | null;
  potion_restock_threshold: number;
  potion_restock_qty: number;
  auto_ball_restock: boolean;
  ball_id: number | null;
  ball_restock_threshold: number;
  ball_restock_qty: number;
  gold_reserve?: number;
  auto_potion_fallback?: boolean;
  auto_center?: boolean;
  auto_center_hp_pct?: number;
  /** Como a conta conecta: "direct" (protocolo do jogo) ou "browser" (janela do navegador). */
  mode?: "direct" | "browser";
  /** Modo navegador: pausa a automação quando a pessoa mexe na janela (padrão: sim). */
  auto_pause_on_input?: boolean;
  /** Modo navegador: minutos sem mexer até retomar sozinha (padrão 5; 0 = nunca). */
  auto_resume_minutes?: number;
}
export interface AdminAccount {
  id: string;
  numericId: number;
  nick: string;
  tokenHint: string;
  deviceHint: string;
  enabled: boolean;
  options: AccountOptions;
  tokenStatus: string;
  tokenDetail: string;
  state: string;
  lastReason: string;
  blocked: { kind: string; detail: string } | null;
}
export interface NotificationItem {
  id: number;
  ts: number;
  level: "info" | "ok" | "warn" | "error";
  title: string;
  message: string;
  fields: { name: string; value: string }[];
  read: boolean;
}
export interface NotificationsResponse {
  unreadCount: number;
  items: NotificationItem[];
}
export interface TestResult {
  ok: boolean;
  kind: string;
  detail: string;
  nick?: string;
  level?: number;
  live?: boolean;
}
export interface ImportResult {
  ok: boolean;
  stage?: string;
  test?: TestResult | null;
  account?: AdminAccount;
  generatedDevice?: boolean;
  warnings?: string[];
}
export interface GlobalSettings {
  ws_url: string;
  report_hour: number;
  /** IANA escolhido, ou "" para seguir o fuso do sistema. */
  report_tz: string;
  /** Fuso do sistema operacional (o que vale quando report_tz é ""). */
  system_tz?: string;
  hasWebhook: boolean;
  discord_enabled: boolean;
  webhookHint: string;
  hasTelegram: boolean;
  telegram_enabled: boolean;
  telegramTokenHint: string;
  telegram_chat_id: string;
  hasNotifier: boolean;
  alert_sell: boolean;
  alert_sell_pct: number;
  alert_sold: boolean;
  /** Minutos de espera antes de reconectar uma conta aberta em outro lugar. */
  external_login_wait_min: number;
  defaultWsUrl: string;
}

export interface TelegramBot {
  id: number;
  username: string;
  name: string;
}
export interface TelegramChat {
  id: string;
  type: "private" | "group" | "supergroup" | "channel";
  title: string;
  username: string;
}

export async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (r.status === 423) {
    notifyVaultLocked(); // cofre trancado: volta para a tela da senha mestra
    throw new AuthError(tr(m.cofreBloqueado));
  }
  if (!r.ok) {
    // `body` leva o JSON do erro inteiro (ex.: `code` e `wait` do chat) para quem precisar além da mensagem.
    throw Object.assign(new Error(j?.error || (Array.isArray(j?.detail) ? tr(m.dadosInvalidos) : `HTTP ${r.status}`)), { body: j });
  }
  return j as T;
}

export interface AuthStatus {
  mode: "setup" | "login";
  authenticated: boolean;
  passwordSet: boolean;
  minPassword: number;
  /** Desktop: o cofre pode guardar a chave neste computador ("Lembrar neste computador"). */
  canRemember?: boolean;
}

/** Chamadas de autenticação: erros (401/403/429) viram mensagens legíveis, não AuthError. */
async function authCall<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, {
    method,
    headers: body !== undefined ? { "content-type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(j?.error || (Array.isArray(j?.detail) ? tr(m.dadosInvalidos) : `HTTP ${r.status}`));
  return j as T;
}

export const authApi = {
  status: () => authCall<AuthStatus>("GET", "/api/auth/status"),
  setup: (password: string, remember?: boolean) =>
    authCall<{ ok: boolean }>("POST", "/api/auth/setup", { password, ...(remember ? { remember: true } : {}) }),
  login: (password: string, remember?: boolean) =>
    authCall<{ ok: boolean }>("POST", "/api/auth/login", { password, ...(remember ? { remember: true } : {}) }),
  logout: () => authCall<{ ok: boolean }>("POST", "/api/auth/logout"),
  changePassword: (current: string | null, next: string) =>
    authCall<{ ok: boolean }>("POST", "/api/auth/password", { current, new: next }),
};

export const admin = {
  accounts: () => call<{ max: number | null; accounts: AdminAccount[] }>("GET", "/api/accounts"),
  loginWindowStatus: () => call<{ available: boolean }>("GET", "/api/login-window"),
  openLoginWindow: (at?: { relogin?: boolean }) =>
    call<{ ok: boolean; nick: string; loginId: string }>("POST", "/api/login-window", at ?? {}),
  importAccount: (b: {
    login_id?: string;
    text?: string;
    nick?: string;
    token?: string;
    device_id?: string;
    options?: Partial<AccountOptions>;
    skip_test?: boolean;
  }) => call<ImportResult>("POST", "/api/accounts/import", b),
  patch: (id: number, b: Record<string, unknown>) => call<{ ok: boolean; account: AdminAccount }>("PATCH", `/api/accounts/${id}`, b),
  remove: (id: number) => call<{ ok: boolean }>("DELETE", `/api/accounts/${id}`),
  restart: (id: number) => call<{ ok: boolean }>("POST", `/api/accounts/${id}/restart`),
  test: (id: number) => call<TestResult>("POST", `/api/accounts/${id}/test`),
  /** Pausa/retoma só os envios automáticos da conta (não confundir com pausar a conta no Pokécentro). */
  setAutomationPaused: (id: number, paused: boolean) =>
    call<{ ok: boolean }>("POST", `/api/accounts/${id}/control`, { paused }),
  /** Conta direta: reabre a sessão numa janela do navegador (volta ao modo direto ao fechar). */
  openBrowser: (id: number) => call<{ ok: boolean }>("POST", `/api/accounts/${id}/open-browser`),
  settings: () => call<GlobalSettings>("GET", "/api/settings"),
  saveSettings: (b: Record<string, unknown>) => call<GlobalSettings>("PUT", "/api/settings", b),
  testWebhook: (gateway?: "discord" | "telegram" | "all") =>
    call<{ ok: boolean; gateway?: string }>("POST", `/api/settings/test-webhook${gateway ? `?gateway=${gateway}` : ""}`),
  /** Assistente do Telegram: sem `token`, usa o bot já salvo. */
  telegramBot: (token?: string) => call<{ bot: TelegramBot }>("POST", "/api/settings/telegram/bot", { token: token ?? "" }),
  telegramChats: (token?: string) => call<{ chats: TelegramChat[] }>("POST", "/api/settings/telegram/chats", { token: token ?? "" }),
  notifications: (limit = 80) => call<NotificationsResponse>("GET", `/api/notifications?limit=${limit}`),
  markNotificationsRead: (id?: number) =>
    call<{ ok: boolean }>("POST", "/api/notifications/read", id === undefined ? {} : { id }),
  clearNotifications: () => call<{ ok: boolean }>("DELETE", "/api/notifications"),
};
