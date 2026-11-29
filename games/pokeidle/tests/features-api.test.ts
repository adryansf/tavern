/**
 * Rotas de features (/api/features/*): auto-venda, juntar coins, anúncios, prey, boss e
 * oferenda/sacrifício. Os testes só de lógica (avisos, auto-prey) ficam em features.test.ts.
 *
 * Conexão real do projeto (sem rede) e um AccountManager mínimo (get/connections).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { Router, Vault, plainBox, type Dict, type VaultHeader } from "@tavern/core";
import { TestClient } from "./helpers/client.ts";

const TMP = mkdtempSync(join(tmpdir(), "pokeidle-tests-"));
process.env.SESSION_FILE = join(TMP, "session_state.json");
process.env.DAILY_FILE = join(TMP, "daily_state.json");

const TOKEN = "tok_" + "z".repeat(30);
const NOW_MS = 1_795_000_000_000; // 2026-11-18 ~12:26 UTC (antes das 18:00 de Brasília)

const M: Dict = {
  api: await import("../src/api/features-api.ts"),
  features: await import("../src/features.ts"),
  auth: await import("../src/auth.ts"),
  store: await import("../src/store.ts"),
  config: await import("../src/config.ts"),
  conn: await import("../src/connection.ts"),
  hunt: await import("../src/hunt.ts"),
  telemetry: await import("../src/telemetry.ts"),
};

/** Grava o que é enviado; `responder(frame)` devolve frames que o "jogo" manda de volta. */
class FakeWS {
  sent: Dict[] = [];
  responder: ((f: Dict) => Dict[] | null | undefined) | null = null;
  conn: any;
  constructor(conn: any) {
    this.conn = conn;
  }
  async send(raw: string) {
    const frame = JSON.parse(raw);
    this.sent.push(frame);
    if (this.responder) {
      for (const reply of this.responder(frame) || []) {
        setImmediate(() => {
          this.conn.hunt.handleFrame(reply);
          this.conn.features.handleFrame(reply);
        });
      }
    }
  }
}

const batalha = (...evs: Dict[]) => ({ t: "batalha", ev: evs });

function online(conn: any, gold = 500_000, nickLevel = 50): FakeWS {
  conn.state = M.conn.State.ONLINE;
  const ws = new FakeWS(conn);
  conn._activeWs = ws;
  conn.hunt._ws = ws;
  conn.market._ws = ws;
  conn.market.clockOffsetMs = 0;
  Object.assign(conn.estado, {
    level: nickLevel, gold, huntSlug: "shellder", servidorAgora: NOW_MS,
    items: { "200": 9, "70001": 3 }, activeId: 1,
    automation: { autoPotion: true, pokemonTravado: [3] },
    pokemons: [
      { id: 1, nome: "Charizard", speciesId: 6, slot: 0, level: 100 },
      { id: 2, nome: "Rattata", speciesId: 19, slot: null, level: 20, nota: 3.6 },
      { id: 3, nome: "Pidgey", speciesId: 16, slot: null, level: 20 },
      { id: 4, nome: "Gyarados", speciesId: 130, slot: null, level: 80, shiny: true },
      { id: 5, nome: "Zubat", speciesId: 41, slot: null, level: 15 },
      { id: 6, nome: "Mewtwo", speciesId: 150, slot: null, level: 70 },
    ],
  });
  conn.serverNowMs = () => NOW_MS;
  return ws;
}

let vault: Vault;
beforeAll(async () => {
  let header: VaultHeader | null = null;
  vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
  await vault.initialize("senha-forte-123");
});

function makeEnv() {
  const store = new M.store.Store(":memory:", plainBox);
  const conns = new Map<number, any>();
  const settings = { wsUrl: M.config.DEFAULT_WS_URL, externalLoginCodes: new Set<number>(), accounts: [] };
  const mgr = {
    get: (id: number) => conns.get(id) ?? null,
    connections: () => [...conns.keys()].sort((a, b) => a - b).map((k) => conns.get(k)),
  };
  const spawn = (data: Dict) => {
    const id: number = store.addAccount(data);
    const conn = new M.conn.AccountConnection(M.config.buildAccountConfig(store.getAccount(id)), settings);
    conn.features.bankCooldownS = 0.0;
    conns.set(conn.acc.index, conn);
    return id;
  };
  const a1 = spawn({ nick: "Ash", token: TOKEN, device_id: "dev-12345678" });
  const a2 = spawn({ nick: "Misty", token: TOKEN + "b", device_id: "dev-87654321" });
  const c1 = mgr.get(a1), c2 = mgr.get(a2);
  const ws1 = online(c1, 500_000), ws2 = online(c2, 12_000);
  c1.hunts.push(
    { slug: "shellder", nome: "Shellder", area: "kanto", nivel: 30, especies: [{ pokeId: 90, nome: "Shellder" }] },
    { slug: "onix", nome: "Onix", area: "kanto", nivel: 40, especies: [{ pokeId: 95, nome: "Onix" }] },
    { slug: "dragonite", nome: "Dragonite", area: "kanto", nivel: 900, especies: [{ pokeId: 149, nome: "Dragonite" }] },
  );
  c1.hunt.session = new M.hunt.HuntSession("shellder");
  for (const c of [c1, c2]) c.notifier.send = () => {};
  const auth = new M.auth.Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  M.api.registerFeatureRoutes(router, mgr, store);
  return { c: new TestClient(router), mgr, c1, c2, ws1, ws2, a1, a2, store };
}

function bankResponder(destLevel = 50, refuse: string | null = null) {
  return (f: Dict): Dict[] => {
    if (f.t === "banco.consultar") {
      if (refuse) return [batalha({ k: "bancoDestino", pedido: f.nick, erro: refuse })];
      return [batalha({ k: "bancoDestino", pedido: f.nick, nick: f.nick, level: destLevel })];
    }
    if (f.t === "banco.coins") {
      return [batalha({ k: "amigoCoinsEnviou", nick: f.nick, valor: f.valor,
        liquido: f.valor - M.features.bankFee(f.valor) })];
    }
    return [];
  };
}

function protResponder(prot: number[], okKind: string) {
  return (f: Dict): Dict[] => {
    if (f.t === "oferenda.protegidos") return [{ t: "oferenda", protegidos: prot }];
    if (f.t === "oferenda.girar" || f.t === "sacrificio.sacrificar") return [batalha({ k: okKind, pokemonIds: f.pokemonIds })];
    return [];
  };
}

describe("features api", () => {
  // ---------------------------------------------------------------- 1) Auto-venda do Depot
  it("auto venda depot sends frame and reflects state", async () => {
    const { c, c1: conn, ws1: ws, a1 } = makeEnv();
    const r = await c.post(`/api/accounts/${a1}/features/auto-venda`, { json: { ativo: true } });
    expect(r.body).toEqual({ ok: true, autoVendaDepot: true });
    expect(ws.sent).toEqual([{ t: "shop.autoVendaDepot", ativo: true }]);
    expect(M.telemetry._automationSnapshot(conn).autoVendaDepot).toBe(true);
    // O jogo também pode desligar (outro cliente): o evento atualiza o estado.
    conn.features.handleFrame(batalha({ k: "autoVendaDepot", ativo: false }));
    expect(M.telemetry._automationSnapshot(conn).autoVendaDepot).toBe(false);
    expect((await c.get(`/api/accounts/${a1}/features`)).body.autoVendaDepot).toBe(false);
  });

  it("auto venda offline is refused", async () => {
    const { c, c1: conn, a1 } = makeEnv();
    conn.state = M.conn.State.DISCONNECTED;
    expect((await c.post(`/api/accounts/${a1}/features/auto-venda`, { json: { ativo: true } })).status).toBe(409);
  });

  it("validates body (422)", async () => {
    const { c, a1 } = makeEnv();
    const r = await c.post(`/api/accounts/${a1}/prey/roll`, { json: { cartela: 2 } });
    expect(r.status).toBe(422);
    expect(Array.isArray(r.body.detail)).toBe(true);
    expect((await c.get("/api/accounts/x/features")).status).toBe(422);
    expect((await c.get("/api/accounts/99/features")).status).toBe(404);
  });

  // ---------------------------------------------------------------- 3) Juntar coins
  it("consolidate preview respects reserve, min and target", async () => {
    const { c, a1, a2, ws1, ws2 } = makeEnv();
    const body = { target: "Brock", accounts: [a1, a2], reserve: 11_500 };
    let r = (await c.post("/api/coins/consolidate/preview", { json: body })).body;
    const [p1, p2] = r.plan;
    expect([p1.status, p1.amount, p1.fee, p1.net]).toEqual(["ok", 488_500, 73_275, 415_225]);
    expect(p2.status).toBe("skip");
    expect(p2.detail).toContain("mínimo"); // 12.000 - 11.500 = 500 < 1.000
    expect(r.total).toEqual({ accounts: 1, amount: 488_500, fee: 73_275, net: 415_225 });
    // A própria conta de destino nunca envia para si mesma.
    r = (await c.post("/api/coins/consolidate/preview", { json: { ...body, target: "ash" } })).body;
    expect(r.plan[0].status).toBe("skip");
    expect(r.plan[0].detail).toContain("destino");
    expect((await c.post("/api/coins/consolidate/preview", { json: { ...body, target: "a b" } })).status).toBe(400);
    expect(ws1.sent).toEqual([]);
    expect(ws2.sent).toEqual([]);
  });

  it("consolidate requires confirm and sends per account", async () => {
    const { c, a1, a2, ws1, ws2 } = makeEnv();
    const body = { target: "Brock", accounts: [a1, a2], reserve: 2_000 };
    const r0 = await c.post("/api/coins/consolidate", { json: body });
    expect(r0.status).toBe(400);
    expect(ws1.sent).toEqual([]);
    ws1.responder = ws2.responder = bankResponder();
    const r = (await c.post("/api/coins/consolidate", { json: { ...body, confirm: true } })).body;
    expect(ws1.sent).toEqual([{ t: "banco.consultar", nick: "Brock" }, { t: "banco.coins", nick: "Brock", valor: 498_000 }]);
    expect(ws2.sent).toEqual([{ t: "banco.consultar", nick: "Brock" }, { t: "banco.coins", nick: "Brock", valor: 10_000 }]);
    expect(r.results.map((x: Dict) => x.status)).toEqual(["enviado", "enviado"]);
    expect(r.total.amount).toBe(508_000);
    expect(r.total.fee).toBe(74_700 + 1_500);
  });

  it("consolidate stops when destination is refused", async () => {
    const { c, a1, ws1 } = makeEnv();
    ws1.responder = bankResponder(50, "banco.nickNaoEncontrado");
    const r = (await c.post("/api/coins/consolidate", { json: { target: "Ninguem", accounts: [a1], confirm: true } })).body;
    expect(ws1.sent).toEqual([{ t: "banco.consultar", nick: "Ninguem" }]); // banco.coins nunca saiu
    expect(r.results[0].status).toBe("recusado");
    expect(r.results[0].detail).toContain("nickNaoEncontrado");
  });

  it("consolidate refuses low level destination", async () => {
    const { c, a1, ws1 } = makeEnv();
    ws1.responder = bankResponder(5);
    const r = (await c.post("/api/coins/consolidate", { json: { target: "Novato", accounts: [a1], confirm: true } })).body;
    expect(ws1.sent.map((f) => f.t)).toEqual(["banco.consultar"]);
    expect(r.results[0].status).toBe("recusado");
  });

  // ---------------------------------------------------------------- 4) Mercado
  it("create item listing", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    const body = { tipo: "item", itemId: 70001, qtd: 2, preco: 900, moeda: "gold" };
    const url = `/api/accounts/${a1}/market/listings`;
    expect((await c.post(url, { json: body })).status).toBe(400); // sem confirm
    let r = await c.post(url, { json: { ...body, qtd: 4, confirm: true } });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("3 livre");
    expect((await c.post(url, { json: { ...body, preco: 1, confirm: true } })).status).toBe(400);
    ws.responder = (f) => (f.t === "market.criar" ? [batalha({ k: "marketCriado", descricao: "2× Item" })] : []);
    r = await c.post(url, { json: { ...body, confirm: true } });
    expect(r.body.ok).toBe(true);
    expect(r.body.confirmed).toBe(true);
    expect(ws.sent).toEqual([{ t: "market.criar", tipo: "item", itemId: 70001, pokemonId: null, casaId: null,
      bicicletaId: null, qtd: 2, preco: 900, moeda: "gold", dias: null }]);
  });

  it("create pokemon listing checks team, collection and days", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    const base = { tipo: "pokemon", preco: 50_000, moeda: "gold", dias: 3, confirm: true };
    const url = `/api/accounts/${a1}/market/listings`;
    expect((await c.post(url, { json: { ...base, pokemonId: 1 } })).status).toBe(400); // ativo
    expect((await c.post(url, { json: { ...base, pokemonId: 3 } })).status).toBe(400); // coleção
    expect((await c.post(url, { json: { ...base, pokemonId: 2, dias: 99 } })).status).toBe(400);
    ws.responder = (f) => (f.t === "market.criar" ? [batalha({ k: "marketCriado", descricao: "Rattata" })] : []);
    const r = (await c.post(url, { json: { ...base, pokemonId: 2 } })).body;
    expect(r.confirmed).toBe(true);
    const last = ws.sent.at(-1)!;
    expect([last.pokemonId, last.dias, last.qtd]).toEqual([2, 3, 1]);
  });

  it("cancel and edit listing", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    expect((await c.post(`/api/accounts/${a1}/market/listings/77/cancel`, { json: {} })).status).toBe(400);
    ws.responder = (f) => {
      if (f.t === "market.cancelar") return [batalha({ k: "marketCancelado" })];
      if (f.t === "market.estender") return [batalha({ k: "marketEstendido", id: f.id, expiraEm: 123 })];
      return [];
    };
    let r = (await c.post(`/api/accounts/${a1}/market/listings/77/cancel`, { json: { confirm: true } })).body;
    expect(r.confirmed).toBe(true);
    expect(ws.sent.at(-1)).toEqual({ t: "market.cancelar", id: 77 });
    r = (await c.patch(`/api/accounts/${a1}/market/listings/78`,
      { json: { preco: 999, moeda: "orb", dias: 2, confirm: true } })).body;
    expect(r.ok).toBe(true);
    expect(r.extended.confirmed).toBe(true);
    expect(ws.sent.slice(-2)).toEqual([{ t: "market.estender", id: 78, dias: 2 },
      { t: "market.editar", id: 78, preco: 999, moeda: "orb" }]);
  });

  // ---------------------------------------------------------------- 5) Prey
  it("prey manual endpoints", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    const dia = M.features.diaDoPrey(NOW_MS);
    expect((await c.post(`/api/accounts/${a1}/prey/roll`, { json: { cartela: 1 } })).status).toBe(400); // bloqueada
    ws.responder = (f) => (f.t === "prey.roletar"
      ? [batalha({ k: "preyRoletou", cartela: 0, categoria: "tudo", c: { lista: [95, 90], bonus: "dano", est: 2, n: [0, 0, 0] } })]
      : [batalha({ k: "preyEscolheu", cartela: 0, c: { lista: [95, 90], pk: f.pk ?? null, bonus: "dano", est: 2, n: [0, 0, 0] } })]);
    let r = (await c.post(`/api/accounts/${a1}/prey/roll`, { json: { cartela: 0 } })).body;
    expect(r.confirmed).toBe(true);
    expect((await c.post(`/api/accounts/${a1}/prey/roll`, { json: { cartela: 0 } })).status).toBe(400); // já roletou hoje
    expect((await c.post(`/api/accounts/${a1}/prey/choose`, { json: { cartela: 0, pk: 149 } })).status).toBe(400);
    r = (await c.post(`/api/accounts/${a1}/prey/choose`, { json: { cartela: 0, pk: 95 } })).body;
    expect(r.confirmed).toBe(true);
    expect(ws.sent.at(-1)).toEqual({ t: "prey.escolher", cartela: 0, dia, pk: 95 });
    const view = (await c.get(`/api/accounts/${a1}/features`)).body.prey;
    expect(view.cartelas[0].pk).toBe(95);
    expect(view.cartelas[0].pkNome).toBe("Onix");
  });

  it("auto prey toggle persists in the account options", async () => {
    const { c, c1, a1, store } = makeEnv();
    const r = (await c.post(`/api/accounts/${a1}/features/auto-prey`, { json: { ativo: true } })).body;
    expect(r).toEqual({ ok: true, autoPrey: true });
    expect(c1.acc.autoPrey).toBe(true);
    expect(store.getAccount(a1).options.auto_prey).toBe(true);
  });

  // ---------------------------------------------------------------- 6) Boss
  it("boss auto toggle", async () => {
    const { c, c1: conn, a1, ws1: ws } = makeEnv();
    conn.bossesJogaveis = [{ key: "entei", name: "Entei", level: 100, minNivelTreinador: 40,
      entrada: { itemId: 70001, qtd: 1, nome: "Boss Token" } }];
    expect((await c.post(`/api/accounts/${a1}/boss/auto`, { json: { ativo: true, key: "raikou" } })).status).toBe(400);
    const r = (await c.post(`/api/accounts/${a1}/boss/auto`, { json: { ativo: true, key: "entei" } })).body;
    expect(r).toEqual({ ok: true, auto: true, key: "entei" });
    expect(ws.sent).toEqual([{ t: "boss.auto", ativo: true, key: "entei" }]);
    const snap = M.telemetry._automationSnapshot(conn);
    expect(snap.bossAuto).toBe(true);
    expect(snap.bossAutoKey).toBe("entei");
    const view = (await c.get(`/api/accounts/${a1}/features`)).body.boss;
    expect(view.bosses[0].entries).toBe(3);
    expect(view.bosses[0].levelOk).toBe(true);
    conn.features.handleFrame(batalha({ k: "bossAuto", ativo: false }));
    expect(M.telemetry._automationSnapshot(conn).bossAuto).toBe(false);
    expect((await c.post(`/api/accounts/${a1}/boss/enter`, { json: { key: "entei" } })).body).toEqual({ ok: true });
    expect(ws.sent.at(-1)).toEqual({ t: "boss.entrar", key: "entei" });
  });

  // ---------------------------------------------------------------- 7) Oferenda / Sacrifício
  it("oferenda blocks shiny, collection, team, legendary and protected", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    ws.responder = protResponder([5], "oferenda");
    expect((await c.post(`/api/accounts/${a1}/oferenda`, { json: { pokemonIds: [2] } })).status).toBe(400); // sem confirm
    expect(ws.sent).toEqual([]);
    let r = await c.post(`/api/accounts/${a1}/oferenda`, { json: { pokemonIds: [1, 2, 3, 4, 5], confirm: true } });
    expect(r.status).toBe(400);
    const reasons = Object.fromEntries(r.body.blocked.map((b: Dict) => [b.id, b.reason]));
    expect(reasons).toEqual({ 1: "ativo", 3: "coleção/travado", 4: "shiny", 5: "protegido pelo jogo" });
    expect(ws.sent.map((f) => f.t)).toEqual(["oferenda.protegidos"]); // nada destruído
    r = await c.post(`/api/accounts/${a1}/sacrificio`, { json: { pokemonIds: [6], confirm: true } });
    expect(r.status).toBe(400);
    expect(r.body.blocked[0].reason).toBe("lendário/mítico");
  });

  it("oferenda and sacrificio send only allowed ids", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    ws.responder = protResponder([], "oferenda");
    let r = (await c.post(`/api/accounts/${a1}/oferenda`, { json: { pokemonIds: [2], confirm: true } })).body;
    expect(r.confirmed).toBe(true);
    expect(r.sent).toEqual([2]);
    expect(ws.sent.at(-1)).toEqual({ t: "oferenda.girar", pokemonIds: [2] });
    ws.responder = protResponder([], "sacrificio");
    r = (await c.post(`/api/accounts/${a1}/sacrificio`, { json: { pokemonIds: [2], confirm: true } })).body;
    expect(r.confirmed).toBe(true);
    expect(ws.sent.at(-1)).toEqual({ t: "sacrificio.sacrificar", pokemonIds: [2] });
    const cand = (await c.get(`/api/accounts/${a1}/destroy/candidates`)).body.pokemons;
    expect(new Set(cand.filter((p: Dict) => p.allowed).map((p: Dict) => p.id))).toEqual(new Set([2, 5]));
  });

  it("consolidate handles an account removed mid-batch without crashing", async () => {
    const { c, mgr, a1, a2, ws1 } = makeEnv();
    const origGet = mgr.get;
    let removedA2 = false;
    ws1.responder = (f) => {
      if (f.t === "banco.coins") removedA2 = true;
      return bankResponder()(f);
    };
    mgr.get = (id: number) => (removedA2 && id === a2 ? null : origGet(id));
    const r = await c.post("/api/coins/consolidate", {
      json: { target: "Brock", accounts: [a1, a2], reserve: 2_000, confirm: true },
    });
    expect(r.status).toBe(200);
    expect(r.body.results.map((x: Dict) => [x.id, x.status])).toEqual([[a1, "enviado"], [a2, "offline"]]);
  });

  it("oferenda limit of five", async () => {
    const { c, a1, ws1: ws } = makeEnv();
    ws.responder = protResponder([], "oferenda");
    const r = await c.post(`/api/accounts/${a1}/oferenda`, { json: { pokemonIds: [2, 5, 7, 8, 9, 10], confirm: true } });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("5");
    expect(ws.sent).toEqual([]);
  });
});
