/** Rotas do painel (/api/accounts, settings, control, open-browser, options.mode). */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Router, Vault, type BrowserBridge, type Dict, type VaultHeader } from "@tavern/core";

const TMP = mkdtempSync(join(tmpdir(), "pokeidle-tests-"));
process.env.SESSION_FILE = join(TMP, "session_state.json");
process.env.DAILY_FILE = join(TMP, "daily_state.json");

const { Auth } = await import("../src/auth.ts");
const { Store } = await import("../src/store.ts");
const { AccountManager } = await import("../src/manager.ts");
const { DailyStats, Notifier } = await import("../src/notify.ts");
const admin = await import("../src/api/admin-api.ts");
const tg = await import("../src/telegram-setup.ts");
const { TestClient } = await import("./helpers/client.ts");

const TOKEN = "tok_" + "z".repeat(30);
const GOOD_JSON = JSON.stringify({ nick: "Ash", token: TOKEN, dispositivo: "dev-12345678" });

let vault: Vault;
beforeAll(async () => {
  let header: VaultHeader | null = null;
  vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
  await vault.initialize("senha-forte-123");
});

const origDeps = { ...admin.deps };
const origLogin = { ...admin.loginWindow };
afterEach(() => {
  Object.assign(admin.deps, origDeps);
  Object.assign(admin.loginWindow, origLogin);
  vi.restoreAllMocks();
});

function fakeBrowser(available = true): BrowserBridge {
  return { available: () => available, open: async () => { throw new Error("not used"); } };
}

function makeClient(o: { browser?: BrowserBridge | null } = {}) {
  admin.deps.probeAccount = async (acc: Dict) => {
    if (acc.token.endsWith("BAD")) return { ok: false, kind: "invalid", detail: "Sessão inválida ou expirada: reimporte a conta" };
    return { ok: true, kind: "ok", detail: "", nick: acc.nick.toUpperCase(), level: 7, hunts: [] };
  };
  vi.spyOn(AccountManager.prototype, "_spawn").mockImplementation(() => {}); // sem rede
  const store = new Store(":memory:", vault);
  const mgr = new AccountManager(store, new Notifier(""), new DailyStats({ path: join(TMP, "d.json") }), { browser: o.browser ?? null });
  const auth = new Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  admin.registerAdminRoutes(router, mgr, store, { browser: o.browser ?? null });
  const c = new TestClient(router);
  return { c, store, mgr };
}

const post = (c: InstanceType<typeof TestClient>, body: unknown) => c.post("/api/accounts/import", { json: body });

describe("admin api", () => {
  it.each([
    GOOD_JSON,
    JSON.stringify({ t: "hello", nick: "Ash", token: TOKEN, delta: 1, dispositivo: "dev-12345678" }),
    "frame: " + GOOD_JSON,
    JSON.stringify({ sessao: JSON.stringify({ nick: "Ash", token: TOKEN }), "id-dispositivo": "dev-12345678" }),
  ])("import accepts formats %#", async (text) => {
    const { c, store } = makeClient();
    const r = await post(c, { text });
    expect(r.status, r.text).toBe(200);
    expect(r.body.ok).toBe(true);
    const acc = r.body.account;
    expect(acc.nick).toBe("ASH"); // o nome oficial vem do welcome
    expect(r.text).not.toContain(TOKEN); // token nunca volta pela API
    expect(r.text).not.toContain("z".repeat(20));
    expect(store.getAccount(acc.numericId)!.device_id).toBe("dev-12345678");
  });

  it("import generates device without proxy warnings", async () => {
    const { c } = makeClient();
    const j = (await post(c, { nick: "Ash", token: TOKEN })).body;
    expect(j.generatedDevice).toBe(true);
    expect(j.warnings.some((w: string) => /proxy/i.test(w))).toBe(false);
  });

  it("all accounts share the app's device id; a different pasted id is replaced, with a warning", async () => {
    const { c, store } = makeClient();
    const first = (await post(c, { text: GOOD_JSON })).body;
    expect(first.warnings).toEqual([]);
    const other = JSON.stringify({ nick: "Misty", token: "tok_" + "m".repeat(30), dispositivo: "dev-outro-99" });
    const second = (await post(c, { text: other })).body;
    expect(second.ok).toBe(true);
    expect(second.warnings).toHaveLength(1);
    expect(store.listAccounts().map((r) => r.device_id)).toEqual(["dev-12345678", "dev-12345678"]);
    expect(store.allSettings()).not.toHaveProperty("device_id"); // não vaza pela API de configurações
  });

  it("login window starts with the app's device id once there is an account", async () => {
    const { c, store } = makeClient({ browser: fakeBrowser() });
    const seen: (string | undefined)[] = [];
    admin.loginWindow.run = async (_b, o) => {
      seen.push(o?.deviceId);
      return { nick: "Ash", token: TOKEN, dispositivo: o?.deviceId || "dev-do-jogo-1" };
    };
    expect((await c.post("/api/login-window")).status).toBe(200);
    expect(seen).toEqual([undefined]); // primeira conta: o jogo gera o ID
    expect((await post(c, { nick: "Ash", token: TOKEN })).status).toBe(200);
    expect((await c.post("/api/login-window")).status).toBe(200);
    expect(seen[1]).toBe(store.sharedDeviceId());
  });

  it.each([
    { text: "" }, { text: "abc" }, { text: JSON.stringify({ nick: "A" }) },
    { nick: "Ash", token: "curto" }, { nick: "", token: TOKEN },
    { nick: "Ash", token: TOKEN, device_id: "inválido!" },
  ])("import rejects bad input %#", async (body) => {
    const { c, store } = makeClient();
    const r = await post(c, body);
    expect(r.status).toBe(400);
    expect("error" in r.body).toBe(true);
    expect(store.countAccounts()).toBe(0);
  });

  it("failed probe does not save but skip_test does", async () => {
    const { c, store } = makeClient();
    const bad = { nick: "Ash", token: "tok_" + "y".repeat(20) + "BAD" };
    const r = await post(c, bad);
    expect(r.status).toBe(200);
    expect(r.body.ok).toBe(false);
    expect(r.body.test.kind).toBe("invalid");
    expect(store.countAccounts()).toBe(0);
    expect((await post(c, { ...bad, skip_test: true })).body.ok).toBe(true);
    expect(store.countAccounts()).toBe(1);
  });

  it("duplicate and enforces max 4 accounts", async () => {
    const { c, store } = makeClient();
    expect((await c.get("/api/accounts")).body.max).toBe(4);
    expect((await post(c, { text: GOOD_JSON })).body.ok).toBe(true);
    expect((await post(c, { text: GOOD_JSON })).status).toBe(409);
    for (let i = 0; i < 3; i++) expect((await post(c, { nick: `N${i}`, token: `tok_${i}` + "q".repeat(20) })).body.ok).toBe(true);
    const fifth = await post(c, { nick: "N3", token: "tok_3" + "q".repeat(20) });
    expect(fifth.status).toBe(409);
    expect(fifth.body.error).toContain("Limite de 4 contas");
    expect(store.countAccounts()).toBe(4);
  });

  it("patch updates nick/token and handles missing/invalid ids", async () => {
    const { c, store } = makeClient();
    const acc = (await post(c, { nick: "Ash", token: TOKEN })).body.account;
    const i = acc.numericId;
    const nextToken = "tok_" + "n".repeat(30);
    const r = await c.patch(`/api/accounts/${i}`, { json: { nick: "Misty", token: nextToken } });
    expect(r.status).toBe(200);
    expect(r.body.account.nick).toBe("Misty");
    expect(r.text).not.toContain(nextToken);
    expect(store.getAccount(i)!.token).toBe(nextToken);
    expect((await c.patch(`/api/accounts/${i}`, { json: { token: "curto" } })).status).toBe(400);
    expect((await c.patch("/api/accounts/999", { json: { nick: "x" } })).status).toBe(404);
    expect((await c.patch("/api/accounts/abc", { json: { nick: "x" } })).status).toBe(422);
  });

  it("toggle, restart, delete", async () => {
    const { c } = makeClient();
    const i = (await post(c, { text: GOOD_JSON })).body.account.numericId;
    const r = await c.patch(`/api/accounts/${i}`, { json: { enabled: false } });
    expect(r.body.account.enabled).toBe(false);
    expect(r.body.account.state).toBe("STOPPED");
    expect((await c.post(`/api/accounts/${i}/restart`)).status).toBe(200);
    expect((await c.delete(`/api/accounts/${i}`)).status).toBe(200);
    expect((await c.delete(`/api/accounts/${i}`)).status).toBe(404);
  });

  it("import and patch accept the new transport options", async () => {
    const { c, store } = makeClient();
    const r = await post(c, { text: GOOD_JSON, options: { mode: "browser", auto_pause_on_input: false } });
    const i = r.body.account.numericId;
    expect(r.body.account.options.mode).toBe("browser");
    expect(r.body.account.options.auto_pause_on_input).toBe(false);
    expect(r.body.account.options.auto_resume_minutes).toBe(5); // padrão
    await c.patch(`/api/accounts/${i}`, { json: { options: { auto_resume_minutes: 0 } } });
    const opts = store.getAccount(i)!.options;
    expect(opts).toMatchObject({ mode: "browser", auto_pause_on_input: false, auto_resume_minutes: 0 }); // merge parcial
    expect((await c.patch(`/api/accounts/${i}`, { json: { options: { mode: "outro" } } })).status).toBe(422);
  });

  it("settings validation and secret masking", async () => {
    const { c } = makeClient();
    const hook = "https://discord.com/api/webhooks/123456/abcDEF-_ghi";
    const tgTok = "123456789:ABCdefGHIjklMNOpqrSTUvwxYZ1234";
    const put = (json: Dict) => c.put("/api/settings", { json });
    expect((await put({ discord_webhook: "http://evil.example/x" })).status).toBe(400);
    expect((await put({ ws_url: "http://x" })).status).toBe(400);
    expect((await put({ ws_url: "wss://evil.example" })).status).toBe(400);
    expect((await put({ ws_url: "wss://pokeidle.io" })).status).toBe(200);
    expect((await put({ telegram_bot_token: "invalido" })).status).toBe(400);
    expect((await put({ telegram_chat_id: "chat invalido!" })).status).toBe(400);
    expect((await put({ report_tz: "Marte/Olimpo" })).status).toBe(400);
    // Fuso: um IANA válido fica salvo; vazio = segue o fuso do sistema (informado em system_tz)
    expect((await put({ report_tz: "Europe/Lisbon" })).body.report_tz).toBe("Europe/Lisbon");
    const followSystem = (await put({ report_tz: "" })).body;
    expect(followSystem.report_tz).toBe("");
    expect(followSystem.system_tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect((await put({ report_hour: 24 })).status).toBe(422);
    const r = await put({ discord_webhook: hook, report_hour: 5, telegram_bot_token: tgTok, telegram_chat_id: "-1001234567890" });
    const j = r.body;
    expect(r.status).toBe(200);
    expect(j.hasWebhook).toBe(true);
    expect(r.text).not.toContain(hook);
    expect(j.hasTelegram).toBe(true);
    expect(r.text).not.toContain(tgTok);
    expect(j.telegram_chat_id).toBe("-1001234567890");
    expect(j.hasNotifier).toBe(true);
    expect(j.report_hour).toBe(5);
    await put({ report_hour: 6 }); // sem o campo: mantém os segredos
    expect((await c.get("/api/settings")).body.hasWebhook).toBe(true);
    expect((await c.get("/api/settings")).body.hasTelegram).toBe(true);
    // Pausa o Discord, mas o Telegram continua ativo => hasNotifier continua true
    const j2 = (await put({ discord_enabled: false })).body;
    expect(j2.discord_enabled).toBe(false);
    expect(j2.hasNotifier).toBe(true);
    // Pausa também o Telegram => hasNotifier vira false
    const j3 = (await put({ telegram_enabled: false })).body;
    expect(j3.telegram_enabled).toBe(false);
    expect(j3.hasNotifier).toBe(false);
    await put({ discord_webhook: "", telegram_bot_token: "", telegram_chat_id: "" });
    const j4 = (await c.get("/api/settings")).body;
    expect(j4.hasWebhook).toBe(false);
    expect(j4.hasTelegram).toBe(false);
  });

  it("alert settings roundtrip", async () => {
    const { c } = makeClient();
    let r = (await c.get("/api/settings")).body;
    expect(r.alert_sell).toBe(true);
    expect(r.alert_sold).toBe(true);
    expect(r.alert_sell_pct).toBe(30);
    r = (await c.put("/api/settings", { json: { alert_sell: false, alert_sell_pct: 50 } })).body;
    expect(r.alert_sell).toBe(false);
    expect(r.alert_sell_pct).toBe(50);
    expect((await c.put("/api/settings", { json: { alert_sell_pct: 1 } })).status).toBe(422);
  });

  it("control route pauses only the automation and resumes paused account on explicit activation", async () => {
    const { c, mgr } = makeClient();
    const i = (await post(c, { text: GOOD_JSON })).body.account.numericId;
    expect((await c.post(`/api/accounts/${i}/control`, { json: { paused: true } })).status).toBe(404); // sem conexão
    const calls: unknown[] = [];
    const pauseCalls: unknown[] = [];
    const fakeConn = {
      manualPaused: true,
      setAutomationPaused: (...a: unknown[]) => calls.push(a),
      setManualPause: async (p: boolean) => {
        pauseCalls.push(p);
        fakeConn.manualPaused = p;
      },
    };
    (mgr as any)._conns.set(i, fakeConn);
    const r = await c.post(`/api/accounts/${i}/control`, { json: { paused: true } });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true });
    expect(calls).toEqual([[true, "manual"]]);
    expect(pauseCalls).toEqual([]);

    const r2 = await c.post(`/api/accounts/${i}/control`, { json: { paused: false } });
    expect(r2.status).toBe(200);
    expect(calls).toEqual([[true, "manual"], [false, "manual"]]);
    expect(pauseCalls).toEqual([false]);
    expect((await c.post(`/api/accounts/${i}/control`, { json: {} })).status).toBe(422);
  });

  it("open-browser needs the desktop browser", async () => {
    const { c, mgr } = makeClient();
    const i = (await post(c, { text: GOOD_JSON })).body.account.numericId;
    (mgr as any)._conns.set(i, { openInBrowser: async () => {}, mode: "direct" });
    expect((await c.post(`/api/accounts/${i}/open-browser`)).status).toBe(400);
    const d = makeClient({ browser: fakeBrowser() });
    const j = (await post(d.c, { text: GOOD_JSON })).body.account.numericId;
    let opened = 0;
    (d.mgr as any)._conns.set(j, { openInBrowser: async () => void opened++, mode: "browser" });
    const r = await d.c.post(`/api/accounts/${j}/open-browser`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ ok: true, mode: "browser" });
    expect(opened).toBe(1);
  });
});

describe("login pela janela do jogo", () => {
  it("only with the desktop browser", async () => {
    const { c } = makeClient({ browser: null });
    expect((await c.get("/api/login-window")).body).toEqual({ available: false });
    const { c: c2 } = makeClient({ browser: fakeBrowser() });
    expect((await c2.get("/api/login-window")).body).toEqual({ available: true });
  });

  it("flow keeps the token server side", async () => {
    const { c } = makeClient({ browser: fakeBrowser() });
    admin.loginWindow.run = async () => ({ nick: "Ash", token: TOKEN, dispositivo: "dev-12345678" });
    expect((await c.get("/api/login-window")).body).toEqual({ available: true });
    const r = await c.post("/api/login-window");
    expect(r.status).toBe(200);
    expect(r.body.nick).toBe("Ash");
    expect(r.text).not.toContain(TOKEN); // o token nunca volta ao painel
    const loginId = r.body.loginId;
    const ok = (await c.post("/api/accounts/import", { json: { login_id: loginId } })).body;
    expect(ok.ok).toBe(true);
    expect(ok.account.nick).toBe("ASH");
    expect(ok.account.options.mode).toBe("browser");
    const again = await c.post("/api/accounts/import", { json: { login_id: loginId } });
    expect(again.status).toBe(400); // o código vale uma vez só
  });

  it("failures and unknown id", async () => {
    const { c } = makeClient({ browser: fakeBrowser() });
    admin.loginWindow.run = async () => {
      throw new admin.LoginError("closed");
    };
    const r = await c.post("/api/login-window");
    expect(r.status).toBe(409);
    expect(r.body.error).toContain("fechada");
    const bad = await c.post("/api/accounts/import", { json: { login_id: "nao-existe" } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toContain("expirou");
  });


  it("parseSession reads the game storage", () => {
    expect(admin.parseSession(JSON.stringify({ nick: "Ash", token: TOKEN }), "dev-12345678"))
      .toEqual({ nick: "Ash", token: TOKEN, dispositivo: "dev-12345678" });
    expect(admin.parseSession(null, null)).toBeNull(); // ainda sem login
    expect(admin.parseSession("lixo", null)).toBeNull();
  });

  it("runLoginWindow polls localStorage and closes the window", async () => {
    let reads = 0;
    let closed = 0;
    const browser: BrowserBridge = {
      available: () => true,
      open: async () => ({
        send: async () => {},
        readLocalStorage: async (k: string) => {
          if (k === "sessao") return ++reads >= 2 ? JSON.stringify({ nick: "Ash", token: TOKEN }) : null;
          return "dev-12345678";
        },
        show() {}, hide() {}, setBanner() {},
        close: async () => void closed++,
      }),
    };
    const found = await admin.runLoginWindow(browser, { timeout: 10 });
    expect(found).toEqual({ nick: "Ash", token: TOKEN, dispositivo: "dev-12345678" });
    expect(closed).toBe(1);
    await expect(admin.runLoginWindow(null)).rejects.toMatchObject({ reason: "unavailable" });
    await expect(
      admin.runLoginWindow({
        available: () => true,
        open: async (_opts, events) => {
          events.onWindowClosed();
          throw new Error("target closed");
        },
      }),
    ).rejects.toMatchObject({ reason: "closed" });
    await expect(
      admin.runLoginWindow({
        available: () => true,
        open: async () => {
          throw new Error("ERR_NAME_NOT_RESOLVED");
        },
      }),
    ).rejects.toMatchObject({ reason: "open_failed" });
  });

  it("blocks opening login window when account limit is reached, but allows relogin and patches credentials once", async () => {
    const { c, store } = makeClient({ browser: fakeBrowser() });
    for (let i = 0; i < 4; i++) {
      expect((await post(c, { nick: `N${i}`, token: `tok_${i}` + "q".repeat(20) })).status).toBe(200);
    }
    const r = await c.post("/api/login-window");
    expect(r.status).toBe(409);
    expect(r.body.error).toContain("Limite de 4 contas");

    const freshTok = "tok_" + "r".repeat(30);
    admin.loginWindow.run = async () => ({ nick: "N0", token: freshTok, dispositivo: "dev-relogin-1" });
    const rl = await c.post("/api/login-window", { json: { relogin: true } });
    expect(rl.status).toBe(200);
    const loginId = rl.body.loginId;

    const patchRes = await c.patch("/api/accounts/1", { json: { login_id: loginId } });
    expect(patchRes.status).toBe(200);
    expect(patchRes.text).not.toContain(freshTok);
    expect(store.getAccount(1)!.token).toBe(freshTok);
    expect(store.getAccount(1)!.device_id).toBe(store.sharedDeviceId()); // o relogin não troca o ID do app

    const reuse = await c.patch("/api/accounts/1", { json: { login_id: loginId } });
    expect(reuse.status).toBe(400);
  });
});

describe("assistente do Telegram", () => {
  const TG = "123456789:ABCdefGHIjklMNOpqrSTUvwxYZ1234";
  const origCall = tg.tgDeps.call;
  afterEach(() => {
    tg.tgDeps.call = origCall;
  });

  const updates = [
    { update_id: 1, message: { chat: { id: 111, type: "private", first_name: "Ana", username: "ana" }, text: "/start" } },
    { update_id: 2, my_chat_member: { chat: { id: -1009, type: "supergroup", title: "Time Shiny" } } },
    { update_id: 3, message: { chat: { id: 111, type: "private", first_name: "Ana", username: "ana" }, text: "oi" } },
    { update_id: 4, message: { chat: { id: 222, type: "private", first_name: "Bia", last_name: "Lima" }, text: "oi" } },
  ];

  it("valida o token e encontra as conversas, a mais recente primeiro", async () => {
    const seen: string[] = [];
    tg.tgDeps.call = async (token, method) => {
      seen.push(`${token}:${method}`);
      if (method === "getMe") return { status: 200, body: { ok: true, result: { id: 9, username: "meu_tavern_bot", first_name: "Idle" } } };
      return { status: 200, body: { ok: true, result: updates } };
    };
    const { c } = makeClient();
    const bot = await c.post("/api/settings/telegram/bot", { json: { token: TG } });
    expect(bot.status).toBe(200);
    expect(bot.body.bot).toEqual({ id: 9, username: "meu_tavern_bot", name: "Idle" });
    const chats = await c.post("/api/settings/telegram/chats", { json: { token: TG } });
    expect(chats.status).toBe(200);
    expect(chats.body.chats).toEqual([
      { id: "222", type: "private", title: "Bia Lima", username: "" },
      { id: "111", type: "private", title: "Ana", username: "ana" },
      { id: "-1009", type: "supergroup", title: "Time Shiny", username: "" },
    ]);
    expect(seen).toEqual([`${TG}:getMe`, `${TG}:getUpdates`]);
  });

  it("usa o token salvo quando nenhum é enviado", async () => {
    let used = "";
    tg.tgDeps.call = async (token) => {
      used = token;
      return { status: 200, body: { ok: true, result: [] } };
    };
    const { c } = makeClient();
    expect((await c.post("/api/settings/telegram/chats", { json: {} })).status).toBe(400); // nada salvo ainda
    await c.put("/api/settings", { json: { telegram_bot_token: TG } });
    const r = await c.post("/api/settings/telegram/chats", { json: {} });
    expect(r.status).toBe(200);
    expect(r.body.chats).toEqual([]);
    expect(used).toBe(TG);
  });

  it("explica token inválido, recusado e bot com webhook", async () => {
    const { c } = makeClient();
    const bad = await c.post("/api/settings/telegram/bot", { json: { token: "nao-e-token" } });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toContain("@BotFather");

    tg.tgDeps.call = async () => ({ status: 401, body: { ok: false } });
    const refused = await c.post("/api/settings/telegram/bot", { json: { token: TG } });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toContain("não reconheceu");

    tg.tgDeps.call = async () => ({ status: 409, body: { ok: false } });
    const hooked = await c.post("/api/settings/telegram/chats", { json: { token: TG } });
    expect(hooked.status).toBe(400);
    expect(hooked.body.error).toContain("webhook");

    tg.tgDeps.call = async () => {
      throw new Error("ECONNRESET");
    };
    const offline = await c.post("/api/settings/telegram/bot", { json: { token: TG } });
    expect(offline.status).toBe(400);
    expect(offline.body.error).toContain("internet");
  });
});
