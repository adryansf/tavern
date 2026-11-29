import { Hub, monotonic, now, plainBox, Router, Vault, type Dict, type VaultHeader } from "@tavern/core";
import { afterEach, expect, test, vi } from "vitest";
import { registerChatRoutes } from "../src/api/chat-api.ts";
import { Auth } from "../src/auth.ts";
import type { AccountManager } from "../src/manager.ts";
import { Store } from "../src/store.ts";
import { BUFFER_MAX, CHANNELS, ChatError, ChatHub, SEND_GAP_S, normalize } from "../src/chat.ts";

function msg(id: number, texto: string | null = "oi", extra: Dict = {}) {
  return { t: "chat", id, ts: 1000 + id, canal: "mundo", idioma: "pt", de: "Ash", nivel: 50, texto, ...extra };
}

function setup() {
  const stream = new Hub();
  const hub = new ChatHub(stream);
  const conn = { acc: { index: 1, nick: "Ash" }, estado: { level: 300 }, canSend: true, chatMuteUntil: 0,
    sendFrame: vi.fn(async (_frame: Dict) => {}) };
  return { stream, hub, conn };
}

test("normalizes plain messages and special game announcements", () => {
  expect(normalize(msg(1))?.text).toBe("oi");
  expect(normalize(msg(2, null, { shinyCaptura: { nick: "Ana", nome: "Eevee" } }))?.kind).toBe("shiny");
  const ad = normalize(msg(3, null, { anuncioChat: { id: 9, nome: "Common Bicycle", qtd: 1, preco: 1157, moeda: "orb" } }))!;
  expect(ad.kind).toBe("ad");
  expect(ad.text).toContain("1.157 Gemas");
  expect(ad.text.startsWith("estou anunciando")).toBe(true);
  expect(ad.ad).toEqual({ qtd: 1, nome: "Common Bicycle", preco: "1.157", moeda: "gemas", id: 9 });
});

test("sanitizes role and guild colour", () => {
  expect(normalize(msg(1, "oi", { cargo: "VIP", guildTag: "DL", guildTagCor: "#ff8800" })))
    .toMatchObject({ cargo: "vip", guild: "DL", guildColor: "#ff8800" });
  expect(normalize(msg(2, "oi", { cargo: 'vip" onclick="x', guildTagCor: "red;background:url(x)" })))
    .toMatchObject({ cargo: "viponclickx", guildColor: null });
});

test("drops junk and messages outside the public Portuguese channels", () => {
  expect(normalize({ t: "chat", texto: "sem id", canal: "mundo" })).toBeNull();
  expect(normalize(msg(1, "oi", { canal: "guild" }))).toBeNull();
  expect(normalize(msg(1, "oi", { idioma: "en" }))).toBeNull();
  expect(normalize(msg(1, "   "))).toBeNull();
  expect(normalize(msg(1, "oi", { apagada: true }))).toBeNull();
});

test("deduplicates messages across accounts and caps the buffer", () => {
  const { conn, hub } = setup();
  for (let i = 1; i <= 3; i++) hub.handleFrame({ ...conn, acc: { index: i, nick: "Ash" } }, msg(1));
  expect(hub.messages("mundo")).toHaveLength(1);
  for (let i = 2; i < BUFFER_MAX + 20; i++) hub.handleFrame(conn, msg(i));
  expect(hub.messages("mundo")).toHaveLength(BUFFER_MAX);
  hub.handleFrame(conn, msg(BUFFER_MAX + 19));
  expect(hub.messages("mundo")).toHaveLength(BUFFER_MAX);
});

test("merges and sorts history and deletes messages", () => {
  const { conn, hub } = setup();
  hub.handleFrame(conn, msg(10));
  hub.handleFrame(conn, { t: "chat.historico", canal: "mundo", mensagens: [msg(3), msg(5), msg(10)] });
  expect(hub.messages("mundo").map(m => m.id)).toEqual([3, 5, 10]);
  hub.handleFrame(conn, { t: "chat.del", id: 5 });
  expect(hub.messages("mundo").map(m => m.id)).toEqual([3, 10]);
});

test("requests history once per empty channel", async () => {
  const { conn, hub } = setup();
  await hub.onOnline(conn);
  await hub.onOnline(conn);
  const requests = conn.sendFrame.mock.calls.map(([frame]) => frame);
  expect(requests.filter(f => f.t === "chat.historico").map(f => f.canal).sort()).toEqual([...CHANNELS].sort());
});

test("validates and cleans outbound text", () => {
  const { conn, hub } = setup();
  const check = (text: string, channel = "mundo") => hub.checkSend(conn, channel, text, 1000);
  expect(check("  olá   mundo ")).toBe("olá mundo");
  for (const [text, code] of [["", "empty"], ["x".repeat(201), "long"], ["veja https://x.com", "link"],
    ["entra em discord.gg/abc", "link"], ["meu site é foo.com", "link"]]) {
    expect(() => check(text)).toThrow(expect.objectContaining({ code }));
  }
  expect(() => check("oi", "guild")).toThrow(expect.objectContaining({ code: "channel" }));
});

test("rejects low level, muted and offline accounts", () => {
  const { conn, hub } = setup();
  const check = () => hub.checkSend(conn, "mundo", "oi");
  conn.estado.level = 9;
  expect(check).toThrow(/nível/);
  conn.estado.level = 50;
  conn.chatMuteUntil = now() * 1000 + 60_000;
  expect(check).toThrow(expect.objectContaining({ code: "muted" }));
  conn.chatMuteUntil = 0;
  conn.canSend = false;
  expect(check).toThrow(expect.objectContaining({ code: "offline", status: 409 }));
});

test("rate limits and rejects recent duplicates", async () => {
  const { conn, hub } = setup();
  await hub.send(conn, "mundo", "primeira");
  const check = () => hub.checkSend(conn, "mundo", "segunda");
  expect(check).toThrow(ChatError);
  expect(check).toThrow(expect.objectContaining({ code: "rate", wait: expect.any(Number) }));
  try {
    check();
  } catch (error) {
    expect(error.wait).toBeGreaterThan(0);
  }
  const later = monotonic() + SEND_GAP_S + 0.1;
  expect(() => hub.checkSend(conn, "mundo", "PRIMEIRA", later)).toThrow(expect.objectContaining({ code: "dup" }));
  expect(hub.checkSend(conn, "mundo", "outra frase", later)).toBe("outra frase");
});

test("sends text to the game with the correct language", async () => {
  const { conn, hub } = setup();
  await hub.send(conn, "comercio", "vendo item");
  expect(conn.sendFrame).toHaveBeenLastCalledWith({ t: "chat.send", canal: "comercio", idioma: "pt", texto: "vendo item" });
});

test("a mute frame blocks only the targeted account", () => {
  const { conn, hub } = setup();
  const other = { ...conn, acc: { index: 2, nick: "Ana" } };
  hub.handleFrame(conn, { t: "chat.mute", ate: now() * 1000 + 60_000 });
  expect(() => hub.checkSend(conn, "mundo", "oi")).toThrow(expect.objectContaining({ code: "muted" }));
  expect(hub.checkSend(other, "mundo", "oi")).toBe("oi");
});

let routeStore: Store | undefined;
afterEach(() => {
  routeStore?._db.close();
  routeStore = undefined;
});

async function setupRoutes() {
  const game = setup();
  routeStore = new Store(":memory:", plainBox);
  let header: VaultHeader | null = null;
  const vault = new Vault({ loadHeader: () => header, saveHeader: value => { header = value; } });
  await vault.initialize("senha-de-teste");
  const auth = new Auth(routeStore, vault);
  const manager = { chat: game.hub, get: (id: number) => id === 1 ? game.conn : null };
  const router = new Router().use(auth.middleware());
  registerChatRoutes(router, manager as unknown as AccountManager, game.stream);
  return { ...game, router };
}

test("the history route gives the messages and sending limits", async () => {
  const { conn, hub, router } = await setupRoutes();
  hub.handleFrame(conn, msg(1, "olá"));
  const response = await router.handle({ method: "GET", path: "/api/chat", query: { canal: "mundo" } });
  expect(response.body).toMatchObject({ messages: [{ text: "olá" }], limits: { gapS: SEND_GAP_S } });
  expect((await router.handle({ method: "GET", path: "/api/chat", query: { canal: "guild" } })).status).toBe(400);
});

test("the send route sends text, rate limits and rejects unknown accounts", async () => {
  const { conn, router } = await setupRoutes();
  const send = (account: number, texto: string) => router.handle({ method: "POST", path: "/api/chat/send",
    body: { account, canal: "mundo", texto } });
  expect((await send(1, "oi gente")).body).toEqual({ ok: true });
  expect(conn.sendFrame).toHaveBeenLastCalledWith(expect.objectContaining({ texto: "oi gente" }));
  expect(await send(1, "de novo")).toMatchObject({ status: 429, body: { code: "rate" } });
  expect((await send(99, "oi")).status).toBe(404);
});

test("the chat topic sends init and live messages", async () => {
  const { conn, hub, stream } = await setupRoutes();
  hub.handleFrame(conn, msg(1, "antes"));
  const listener = vi.fn();
  const unsubscribe = stream.subscribe("chat", listener);
  expect(listener).toHaveBeenNthCalledWith(1, expect.objectContaining({
    type: "init", messages: expect.objectContaining({ mundo: [expect.objectContaining({ text: "antes" })] }),
  }));
  hub.handleFrame(conn, msg(2, "agora"));
  expect(listener).toHaveBeenNthCalledWith(2, { type: "chat", msg: normalize(msg(2, "agora")) });
  unsubscribe();
  hub.handleFrame(conn, msg(3));
  expect(listener).toHaveBeenCalledTimes(2);
});
