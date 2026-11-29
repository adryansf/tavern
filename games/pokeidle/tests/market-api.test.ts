/**
 * Rotas do mercado (/api/market/*): login, validação das regras, CRUD, sniper, favoritos,
 * conta offline e as rotas da Análise (site com queda para os dados locais).
 * Os testes do cliente/serviço de mercado ficam em market-service.test.ts.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Router, Vault, plainBox, type Dict, type VaultHeader } from "@tavern/core";
import { TestClient } from "./helpers/client.ts";

const TMP = mkdtempSync(join(tmpdir(), "pokeidle-tests-"));
process.env.SESSION_FILE = join(TMP, "session_state.json");
process.env.DAILY_FILE = join(TMP, "daily_state.json");


const M: Dict = {
  api: await import("../src/api/market-api.ts"),
  auth: await import("../src/auth.ts"),
  store: await import("../src/store.ts"),
  market: await import("../src/market.ts"),
  ms: await import("../src/market-service.ts"),
  mh: await import("../src/market-hub.ts"),
  notify: await import("../src/notify.ts"),
  actions: await import("../src/api/actions-api.ts"),
};

const RESUMO = {
  dias: 7, diasComDados: 7,
  totais: { vendas: 1000, ouro: 5_000_000, gema: 900 },
  maisVendidos: [
    { nome: "Earth Stone", moeda: "ouro", categoria: "item", vendas: 600, unidades: 3000, volume: 3_000_000,
      mediana: 1000.0, p25: 900.0, p75: 1100.0 },
    { nome: "Furious Scizor", moeda: "gema", categoria: "pokemon", vendas: 50, unidades: 50, volume: 500,
      mediana: 10, p25: 9, p75: 15 },
    { nome: "Earth Stone", moeda: "gema", categoria: "item", vendas: 5, unidades: 5, volume: 50,
      mediana: 10, p25: 9, p75: 11 },
  ],
  tendencias: {
    sobem: [{ nome: "Fire Stone", moeda: "ouro", categoria: "item", antes: 100, depois: 150, variacao: 0.5,
      vendas: 40, serie: [100, 110, 150] },
    { nome: "Raro", moeda: "ouro", categoria: "item", antes: 1, depois: 9, variacao: 8, vendas: 2, serie: [] }],
    caem: [{ nome: "Sun Stone", moeda: "ouro", categoria: "item", antes: 200, depois: 100, variacao: -0.5,
      vendas: 30, serie: [200, 150, 100] }],
    todas: [{ nome: "Earth Stone", moeda: "ouro", categoria: "item", antes: 1000, depois: 1100, variacao: 0.1,
      vendas: 600, serie: [1000, 1050, 1100] }],
  },
  inflacao: { itensOuro: [{ dia: "2026-11-14", indice: 100, coisas: 20 }, { dia: "2026-11-20", indice: 105.5, coisas: 20 }],
    itensGema: [] },
  cobertura: { ws: { min: 1_000, max: 2_000 }, total: 1_670_000 },
};

/** Websocket de mentira: guarda o que foi enviado. */
class FakeWS {
  sent: Dict[] = [];
  async send(raw: string) {
    this.sent.push(JSON.parse(raw));
  }
}

class FakeConn {
  market: any;
  estado: Dict;
  acc: Dict;
  mercadoCfg = { catalogo: [{ id: 23, nome: "Cocoon Stone", categoria: "stone" }] };
  itensNossos = {};
  inventory = { pokemons: () => [{ id: 7, nome: "Pikachu", shiny: true }, { id: 8, nome: "Pikachu", shiny: true },
    { id: 9, nome: "Rattata", shiny: false }] };
  constructor(idx = 1, nick = "Ash", gold = 10_000) {
    this.market = new M.market.MarketClient(`acc${idx}`, {});
    this.market.bind(new FakeWS());
    this.estado = { gold, orbs: 0 };
    this.acc = { index: idx, nick, name: `ACC${idx}` };
  }
}

let vault: Vault;
beforeAll(async () => {
  let header: VaultHeader | null = null;
  vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
  await vault.initialize("senha-forte-123");
});

afterEach(() => vi.restoreAllMocks());

function makeEnv() {
  const store = new M.store.Store(":memory:", plainBox);
  const conns = new Map<number, any>();
  const mgr: Dict = {
    get: (id: number) => conns.get(id) ?? null,
    connections: () => [...conns.keys()].sort((a, b) => a - b).map((k) => conns.get(k)),
  };
  mgr.market = new M.ms.MarketService(mgr, store, new M.notify.Notifier(""));
  mgr.market._collectAt = Infinity; // a coleta da aba Análise tem os testes dela (market-stats)
  const conn = new FakeConn();
  conns.set(1, conn);
  const auth = new M.auth.Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  M.api.registerMarketRoutes(router, mgr, store);
  return { c: new TestClient(router), mgr, conns, conn, store };
}

const snipeBody = (kw: Dict = {}) => ({ kind: "snipe", target: "item", item_id: 23, moeda: "gold", max_price: 100,
  account_ids: [1], budget_daily: 1000, ...kw });

describe("market api", () => {
  it("rule validation", async () => {
    const { c } = makeEnv();
    const post = (b: Dict) => c.post("/api/market/rules", { json: b });
    expect((await post(snipeBody())).status).toBe(200);
    expect((await post(snipeBody({ budget_daily: 0 }))).status).toBe(200); // orçamento diário é opcional (0 = sem limite)
    expect((await post(snipeBody({ max_price: 0 }))).status).toBe(422); // sem teto de preço
    expect((await post(snipeBody({ account_ids: [] }))).status).toBe(422);
    expect((await post(snipeBody({ account_ids: [9] }))).status).toBe(422); // conta inexistente
    expect((await post({ kind: "alert", target: "item", max_price: 5 })).status).toBe(422); // falta o item
    const r = await post({ kind: "snipe", target: "pokemon", max_price: 500, account_ids: [1], budget_daily: 1000 });
    expect(r.status).toBe(200);
    expect(r.body.label).toBe("Qualquer Pokémon"); // sem nome: qualquer um, só pelo preço
    expect((await post({ kind: "alert", target: "pokemon", max_price: 0 })).status).toBe(422); // mas o preço é obrigatório
    expect((await post({ kind: "alert", target: "pokemon", busca: "Pikachu", max_price: 5 })).status).toBe(200);
    expect((await post({ kind: "alert", target: "item", item_id: 23, below_avg_pct: 20 })).status).toBe(200);
    // regra entre campos: erro com a lista em `detail`
    const bad = await post({ kind: "alert", target: "item", item_id: 23, elemento: "LAVA", max_price: 5 });
    expect(bad.status).toBe(422);
    expect(bad.body.detail[0].msg).toBe("Value error, elemento inválido");
  });

  it("rule crud and sniper switch", async () => {
    const { c } = makeEnv();
    const r = (await c.post("/api/market/rules", { json: snipeBody() })).body;
    const rid = r.id;
    expect(r.label).toBe("Cocoon Stone");
    expect((await c.post(`/api/market/rules/${rid}/toggle`)).body.enabled).toBe(false);
    expect((await c.get("/api/market/rules")).body.sniperEnabled).toBe(false);
    expect((await c.put("/api/market/sniper", { json: { enabled: true } })).body).toEqual({ sniperEnabled: true });
    expect((await c.get("/api/market/rules")).body.sniperEnabled).toBe(true);
    expect((await c.delete(`/api/market/rules/${rid}`)).body).toEqual({ ok: true });
    expect((await c.get("/api/market/rules")).body.rules).toEqual([]);
  });

  it("edit rule keeps kind and checks the accounts", async () => {
    const { c } = makeEnv();
    const rid = (await c.post("/api/market/rules", { json: snipeBody() })).body.id;
    const r = await c.put(`/api/market/rules/${rid}`, { json: snipeBody({ max_price: 250 }) });
    expect(r.status).toBe(200);
    expect(r.body.spec.max_price).toBe(250);
    expect((await c.put(`/api/market/rules/${rid}`, { json: { kind: "alert", item_id: 23, max_price: 5 } })).status).toBe(422);
    expect((await c.put("/api/market/rules/999", { json: snipeBody() })).status).toBe(404);
  });

  it("favs", async () => {
    const { c } = makeEnv();
    expect((await c.post("/api/market/favs", { json: { item_id: 23, on: true } })).body).toEqual({ favs: [23] });
    expect((await c.post("/api/market/favs", { json: { item_id: 23, on: false } })).body).toEqual({ favs: [] });
  });

  it("offline returns 409", async () => {
    const { c, conn } = makeEnv();
    conn.market.unbind();
    const r = await c.get("/api/market/overview");
    expect(r.status).toBe(409);
    expect(r.body.error).toContain("online");
  });

  it("rule accepts many accounts", async () => {
    const { c, conns } = makeEnv();
    conns.set(2, new FakeConn(2, "Misty"));
    const post = (b: Dict) => c.post("/api/market/rules", { json: b });
    const r = (await post(snipeBody({ account_ids: [1, 2, 2] }))).body;
    expect(r.spec.account_ids).toEqual([1, 2]); // sem repetidas; 1ª = legado
    expect((await post(snipeBody({ account_ids: [1, 9] }))).status).toBe(422); // uma delas não existe
    expect((await post(snipeBody({ account_ids: [] }))).status).toBe(422);
    expect(M.ms.ruleAccountIds({ account_ids: [1, 2, 2] })).toEqual([1, 2]);
  });

  it("validates the query string", async () => {
    const { c } = makeEnv();
    expect((await c.get("/api/market/item")).status).toBe(422); // itemId obrigatório
    expect((await c.get("/api/market/vitrine?moeda=xp")).status).toBe(422);
    const r = await c.get("/api/market/vitrine?elemento=lava");
    expect(r.status).toBe(422);
    expect(r.body).toEqual({ error: "elemento inválido" });
    expect((await c.get("/api/market/species-sprite/0")).body).toEqual({ error: "espécie inválida" });
  });

  it("stats routes use site and fall back to local", async () => {
    const { c } = makeEnv();
    vi.spyOn(M.mh.HubClient.prototype, "_fetch").mockImplementation(async (url: unknown) =>
      String(url).includes("resumo") ? RESUMO
        : { pontos: [{ dia: "2026-11-01", mediana: 10, p25: 8, p75: 12, vendas: 3, unidades: 5, volume: 50 }] });
    let r = (await c.get("/api/market/stats?moeda=gold&period=7d")).body;
    expect(r.source).toBe("hub");
    expect(r.groups[0].name).toBe("Earth Stone");
    let d = (await c.get("/api/market/stats/detail?kind=item&name=Earth%20Stone&period=7d")).body;
    expect(d.source).toBe("hub");
    expect(d.points[0].avg).toBe(10.0);

    vi.restoreAllMocks();
    vi.spyOn(M.mh.HubClient.prototype, "_fetch").mockRejectedValue(new M.mh.HubError("fora"));
    vi.spyOn(M.mh.HubClient.prototype, "get").mockRejectedValue(new M.mh.HubError("fora"));
    r = (await c.get("/api/market/stats?moeda=gold&period=7d")).body;
    expect(r.source).toBe("local");
    expect(r.hubDown).toBe(true);
    expect((await c.get("/api/market/stats?moeda=gold&period=24h")).body.hubDown).toBe(false);
    d = (await c.get("/api/market/stats/detail?kind=item&name=Earth%20Stone&period=7d")).body;
    expect(d.source).toBe("local");
  });

  it("rejects non-finite numeric strings and returns lowercase cache-control for species sprite", async () => {
    const { c } = makeEnv();
    expect((await c.post("/api/market/rules", { json: snipeBody({ below_avg_pct: "Infinity" }) })).status).toBe(422);
    expect((await c.post("/api/market/rules", { json: snipeBody({ max_price: "9".repeat(400) }) })).status).toBe(422);
    vi.spyOn(M.mh.HubClient.prototype, "sprite").mockResolvedValue(Buffer.from([137, 80, 78, 71]));
    const sp = await c.get("/api/market/species-sprite/25");
    expect(sp.status).toBe(200);
    expect(sp.headers["cache-control"]).toBe("private, max-age=604800, immutable");
    expect("Cache-Control" in sp.headers).toBe(false);
  });

  it("vitrine passes every game filter through", async () => {
    const { c, mgr } = makeEnv();
    const spy = vi.spyOn(mgr.market, "vitrine").mockResolvedValue({ now: 1, total: 0, page: 0, perPage: 20, listings: [] });
    const r = await c.get("/api/market/vitrine?moeda=orb&elementos=FIRE,dragon&tiposUnidos=false&criterios=nota,iv&soMega=true"
      + "&semOutland=true&nivelMin=100&nivelMax=500&qualidadeMin=1.2&notaMin=4.5&precoMax=9000&ivAtkMin=30&ivSpdMax=20&pagina=3");
    expect(r.status).toBe(200);
    const [params] = spy.mock.calls[0];
    expect(params).toMatchObject({ tipo: "pokemon", moeda: "orb", elementos: ["FIRE", "DRAGON"], tiposUnidos: false, criterios: ["nota", "iv"],
      soMega: true, semOutland: true, nivelMin: 100, nivelMax: 500, qualidadeMin: 1.2, notaMin: 4.5, precoMax: 9000, ivAtkMin: 30,
      ivSpdMax: 20, pagina: 3, soShiny: false });
    expect((await c.get("/api/market/vitrine?nivelMin=50&nivelMax=10")).status).toBe(422);
    expect((await c.get("/api/market/vitrine?ivAtkMin=40")).status).toBe(422);
  });

  it("price route: shiny table and market comparables from the site", async () => {
    const { c } = makeEnv();
    const ESP = { pokeId: 4, name: "Charmander", looktype: 60004, baseHp: 39, baseAtk: 52, baseDef: 43, baseSpAtk: 60, baseSpDef: 50, baseSpeed: 65 };
    Object.assign(M.actions._catalog, { exp: Date.now() / 1000 + 3600, compact: {}, full: new Map([[4, ESP]]) });
    const urls: string[] = [];
    vi.spyOn(M.mh.HubClient.prototype, "_fetch").mockImplementation(async (url: unknown) => {
      urls.push(String(url));
      return { especie: "Charmander", vendas: [[100, 4, 1, 100, null, 40, "g", 1], [120, 4.1, 1, 100, null, 60, "g", 2], [90, 4, 1, 90, null, 5_000_000, "o", 3]] };
    });
    let r = await c.post("/api/market/price", { json: { speciesId: 4, shiny: false, level: 100, nota: 4 } });
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe("market");
    expect(r.body.name).toBe("Charmander");
    expect(r.body.market.moeda.gema.n).toBe(2);
    expect(r.body.market.moeda.ouro.n).toBe(1);
    expect(urls[0]).toBe("https://pokeidleguide.io/data/mercado-precos/charmander.json");

    r = await c.post("/api/market/price", { json: { name: "charmander", shiny: true, level: 50, nef: 7.2 } });
    expect(r.body.kind).toBe("shiny");
    expect(r.body.shiny.total).toBe(2000 + 20000);
    expect(urls).toHaveLength(1); // shiny não consulta o site

    expect((await c.post("/api/market/price", { json: { shiny: false } })).status).toBe(422);

    const cand = await c.post("/api/market/vale/candidate", { json: { speciesId: 4, level: 200, iv: 96, potencia: 1, quality: 1 } });
    expect(cand.status).toBe(200);
    expect(cand.body).toMatchObject({ speciesId: 4, level: 200, stats: { atk: 2 * (52 + 32) } });
    expect((await c.post("/api/market/vale/candidate", { json: { speciesId: 999, level: 5 } })).status).toBe(404);
  });
});
