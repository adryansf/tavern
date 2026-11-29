import { plainBox, Router, type Dict } from "@tavern/core";
import { afterEach, expect, test, vi } from "vitest";
import { registerActionRoutes } from "../src/api/actions-api.ts";
import { buildAccountConfig, DEFAULT_WS_URL } from "../src/config.ts";
import { AccountConnection, State } from "../src/connection.ts";
import type { AccountManager } from "../src/manager.ts";
import { Store } from "../src/store.ts";
import { accountSnapshot } from "../src/telemetry.ts";
import { DIA_MS, PASSE_FUSO_MS, diaDoPasse, passePublico, podeResgatar } from "../src/battle-pass.ts";

const HOJE_MS = 20_000 * DIA_MS + PASSE_FUSO_MS + 5_000;

test("the day rolls over at Brasília midnight", () => {
  expect(diaDoPasse(HOJE_MS)).toBe(20_000);
  expect(diaDoPasse(HOJE_MS - 10_000)).toBe(19_999);
});

test("allows claiming each track once per day", () => {
  const hoje = diaDoPasse(HOJE_MS);
  expect(podeResgatar(null, HOJE_MS)).toBe(true);
  expect(podeResgatar({ ultimo: hoje - 1, degrau: 3 }, HOJE_MS)).toBe(true);
  expect(podeResgatar({ ultimo: hoje, degrau: 3 }, HOJE_MS)).toBe(false);
  const vip = { ultimo: hoje, degrau: 3, vipAte: HOJE_MS + 10 * DIA_MS };
  expect(podeResgatar({ ...vip, ultimoVip: hoje - 1 }, HOJE_MS)).toBe(true);
  expect(podeResgatar({ ...vip, ultimoVip: hoje }, HOJE_MS)).toBe(false);
});

test("exposes the public pass state", () => {
  expect(passePublico(null)).toBeNull();
  expect(passePublico({ ultimo: 1, degrau: 2, x: 9 })?.degrau).toBe(2);
});

let store: Store | undefined;
afterEach(() => {
  store?._db.close();
  store = undefined;
});

function setup() {
  const account = buildAccountConfig({ id: 1, nick: "Ash", token: "tok_" + "z".repeat(30), device_id: "dev-12345678" });
  const conn = new AccountConnection(account, { wsUrl: DEFAULT_WS_URL, externalLoginCodes: new Set(), accounts: [account] });
  conn.state = State.ONLINE;
  conn.estado.level = 50;
  const sent: Dict[] = [];
  conn._activeWs = {
    kind: "direct", open: true, async close() {}, async *messages() {},
    async send(raw) {
      sent.push(JSON.parse(raw));
      conn._onPass({ t: "passe", resgate: { degrau: 2, premios: [{ trilha: "free", tipo: "coins", qtd: 5 }] } });
    },
  };
  vi.spyOn(conn, "serverNowMs").mockReturnValue(HOJE_MS);
  store = new Store(":memory:", plainBox);
  const router = new Router();
  const manager = { get: (id: number) => id === 1 ? conn : null } as unknown as AccountManager;
  registerActionRoutes(router, manager, store);
  return { conn, sent, claim: (id = 1) => router.handle({ method: "POST", path: `/api/accounts/${id}/pass/claim` }) };
}

test("the game reply confirms the claim route", async () => {
  const { conn, sent, claim } = setup();
  conn.estado.passe = { ultimo: diaDoPasse(HOJE_MS) - 1, degrau: 1 };
  expect((await claim()).body).toMatchObject({ confirmed: true, claim: { degrau: 2 } });
  expect(sent).toEqual([{ t: "passe.resgatar" }]);
});

test("the claim route rejects claims that are unavailable", async () => {
  const { conn, claim } = setup();
  conn.estado.passe = { ultimo: diaDoPasse(HOJE_MS), degrau: 4 };
  expect((await claim()).status).toBe(409);
  conn.estado.level = 5;
  expect((await claim()).status).toBe(400);
  conn.state = State.DISCONNECTED;
  expect((await claim()).status).toBe(409);
  expect((await claim(99)).status).toBe(404);
});

test("the telemetry snapshot includes the public pass state", () => {
  const { conn } = setup();
  conn.estado.passe = { ultimo: 7, degrau: 3, total: 12, vipAte: 0, extra: "x" };
  const state = accountSnapshot(conn).pass;
  expect(state).toMatchObject({ degrau: 3, total: 12 });
  expect(state).not.toHaveProperty("extra");
});
