/**
 * Rotas do chat do painel.
 *
 *     GET  /api/chat?canal=mundo     histórico do canal (até 200 mensagens)
 *     POST /api/chat/send            envia por uma conta: {account, canal, texto}
 *     Hub "chat"                     tempo real: init, chat, history, del, notice
 */
import { json, msgs, pyRound, tx, type Hub, type Router } from "@tavern/core";
import { CHANNELS, ChatError, MAX_LEN, MIN_LEVEL, SEND_GAP_S } from "../chat.ts";
import type { AccountManager } from "../manager.ts";
import { F, validateBody, validateQuery } from "./validate.ts";

const m = msgs({
  canalInvalido: { pt: "Canal inválido.", en: "Invalid channel.", es: "Canal no válido." },
  semConta: {
    pt: "Conta não encontrada ou desligada.",
    en: "Account not found or turned off.",
    es: "Cuenta no encontrada o apagada.",
  },
});

export const ChatSendIn = {
  account: F.int(),
  canal: F.str(),
  texto: F.str({ maxLength: 2000 }),
};

/**
 * `hub` (ctx.hub do host): o ChatHub passa a publicar no tópico "chat" dele, e cada inscrito novo recebe
 * primeiro o frame `init` com o histórico de todos os canais (o que o WS mandava ao aceitar a conexão).
 */
export function registerChatRoutes(router: Router, manager: AccountManager, hub: Hub | null = null): void {
  const chat = manager.chat;
  if (hub) {
    chat.hub = hub;
    hub.setInitial("chat", () => [{ type: "init", messages: Object.fromEntries(CHANNELS.map((c) => [c, chat.messages(c)])) }]);
  }

  router.get("/api/chat", (req) => {
    const q = validateQuery(req, { canal: F.str({ default: "mundo" }) });
    if (!CHANNELS.includes(q.canal)) return json(400, { error: tx(m.canalInvalido) });
    return {
      canal: q.canal, channels: [...CHANNELS], limits: { maxLen: MAX_LEN, minLevel: MIN_LEVEL, gapS: SEND_GAP_S },
      messages: chat.messages(q.canal),
    };
  });

  router.post("/api/chat/send", async (req) => {
    const body = validateBody(req, ChatSendIn);
    const conn = manager.get(body.account);
    if (conn === null) return json(404, { error: tx(m.semConta), code: "account" });
    try {
      await chat.send(conn, body.canal, body.texto);
    } catch (e) {
      if (e instanceof ChatError) return json(e.status, { error: e.text, code: e.code, wait: pyRound(e.wait, 1) });
      if (e instanceof Error && e.name !== "AbortError") return json(409, { error: e.message, code: "offline" });
      throw e;
    }
    return { ok: true };
  });
}
