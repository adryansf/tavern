/**
 * Assistente de configuração do Telegram (Central de notificações → Canais).
 *
 * 1. `telegramBotInfo(token)`: valida o token no `getMe` e devolve o @ do bot.
 * 2. `telegramFindChats(token)`: lê as mensagens recentes do bot (`getUpdates`, sem consumir nada) e devolve as
 *    conversas que falaram com ele, a mais recente primeiro. O painel pergunta "enviar para Fulano?" e salva o Chat ID.
 */
import { httpRequest, isDict, msgs, tx, type Dict } from "@tavern/core";

const tm = msgs({
  semInternet: {
    pt: "Não foi possível falar com o Telegram. Verifique a internet e tente de novo.",
    en: "Couldn't reach Telegram. Check your internet connection and try again.",
    es: "No se pudo conectar con Telegram. Revisa tu conexión a internet e inténtalo de nuevo.",
  },
  tokenInvalido: {
    pt: "O Telegram não reconheceu esse token. Copie de novo a mensagem do @BotFather.",
    en: "Telegram didn't recognize that token. Copy the message from @BotFather again.",
    es: "Telegram no reconoció ese token. Vuelve a copiar el mensaje de @BotFather.",
  },
  webhook: {
    pt: "Esse bot já está ligado a outro sistema (webhook ativo). Crie um bot novo no @BotFather só para o Tavern.",
    en: "This bot is already connected to another system (active webhook). Create a new bot in @BotFather just for Tavern.",
    es: "Este bot ya está conectado a otro sistema (webhook activo). Crea un bot nuevo en @BotFather solo para Tavern.",
  },
  esperar: {
    pt: "O Telegram pediu para esperar um pouco. Tente de novo em instantes.",
    en: "Telegram asked to wait a bit. Try again in a moment.",
    es: "Telegram pidió esperar un poco. Inténtalo de nuevo en un momento.",
  },
  recusou: { pt: "O Telegram recusou o pedido (HTTP {status}).", en: "Telegram refused the request (HTTP {status}).", es: "Telegram rechazó la solicitud (HTTP {status})." },
  inesperada: { pt: "Resposta inesperada do Telegram.", en: "Unexpected response from Telegram.", es: "Respuesta inesperada de Telegram." },
});
import { TELEGRAM_API_BASE } from "./notify.ts";

export interface TelegramBot {
  id: number;
  username: string;
  name: string;
}

export interface TelegramChat {
  id: string;
  type: "private" | "group" | "supergroup" | "channel";
  /** Nome da pessoa ou título do grupo/canal. */
  title: string;
  username: string;
}

/** Erro com mensagem pronta para o painel. */
export class TelegramSetupError extends Error {}

/** Trocável nos testes (sem rede). */
export const tgDeps = {
  call: async (token: string, method: string, params: Dict = {}): Promise<{ status: number; body: Dict }> => {
    const r = await httpRequest(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
      timeout: 12,
    });
    let body: Dict = {};
    try {
      const j = r.json();
      if (isDict(j)) body = j;
    } catch {
      /* resposta sem JSON */
    }
    return { status: r.status, body };
  },
};

async function call(token: string, method: string, params: Dict = {}): Promise<unknown> {
  let r: { status: number; body: Dict };
  try {
    r = await tgDeps.call(token, method, params);
  } catch {
    throw new TelegramSetupError(tx(tm.semInternet));
  }
  if (r.status === 401 || r.status === 404) {
    throw new TelegramSetupError(tx(tm.tokenInvalido));
  }
  if (r.status === 409) {
    throw new TelegramSetupError(tx(tm.webhook));
  }
  if (r.status === 429) throw new TelegramSetupError(tx(tm.esperar));
  if (r.body.ok !== true) {
    throw new TelegramSetupError(tx(tm.recusou, { status: r.status }));
  }
  return r.body.result;
}

export async function telegramBotInfo(token: string): Promise<TelegramBot> {
  const me = await call(token, "getMe");
  if (!isDict(me) || typeof me.id !== "number") throw new TelegramSetupError(tx(tm.inesperada));
  return { id: me.id, username: String(me.username ?? ""), name: String(me.first_name ?? me.username ?? "") };
}

const CHAT_KEYS = ["message", "edited_message", "channel_post", "edited_channel_post", "my_chat_member"] as const;

function chatOf(chat: unknown): TelegramChat | null {
  if (!isDict(chat) || (typeof chat.id !== "number" && typeof chat.id !== "string")) return null;
  const type = String(chat.type ?? "");
  if (type !== "private" && type !== "group" && type !== "supergroup" && type !== "channel") return null;
  const person = [chat.first_name, chat.last_name].filter((v) => typeof v === "string" && v).join(" ");
  return {
    id: String(chat.id),
    type,
    title: String(chat.title ?? (person || chat.username || chat.id)),
    username: typeof chat.username === "string" ? chat.username : "",
  };
}

/** Conversas que mandaram algo ao bot (ou o adicionaram) nas últimas 24 h, a mais recente primeiro, sem repetir. */
export async function telegramFindChats(token: string): Promise<TelegramChat[]> {
  const updates = await call(token, "getUpdates", { timeout: 0, limit: 100, allowed_updates: [...CHAT_KEYS] });
  if (!Array.isArray(updates)) return [];
  const seen = new Map<string, TelegramChat>();
  for (const u of [...updates].reverse()) {
    if (!isDict(u)) continue;
    for (const k of CHAT_KEYS) {
      const c = isDict(u[k]) ? chatOf(u[k].chat) : null;
      if (c && !seen.has(c.id)) seen.set(c.id, c);
    }
  }
  return [...seen.values()];
}
