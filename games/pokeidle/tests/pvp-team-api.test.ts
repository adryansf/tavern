/**
 * Rotas de time do PVP (pvp-team-api.ts) e ficha do Pokémon (pokemon-sheet-api.ts):
 * salvar a equipe, roster (filtros/ordem), fichas de Pokémon de outros (mercado, chat, anúncio) e a calculadora.
 * Os testes do PvpManager, pvp_power, pokemon_calc e das rotas do pvp_api ficam nos ports desses módulos.
 *
 * O catálogo falso entra pelo cache (`_catalog`) já preenchido.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Router, Vault, plainBox, type Dict, type VaultHeader } from "@tavern/core";
import { TestClient } from "./helpers/client.ts";

const TMP = mkdtempSync(join(tmpdir(), "pokeidle-tests-"));
process.env.SESSION_FILE = join(TMP, "session_state.json");
process.env.DAILY_FILE = join(TMP, "daily_state.json");

const TOKEN = "tok_" + "z".repeat(30);

const M: Dict = {
  team: await import("../src/api/pvp-team-api.ts"),
  sheet: await import("../src/api/pokemon-sheet-api.ts"),
  actions: await import("../src/api/actions-api.ts"),
  auth: await import("../src/auth.ts"),
  store: await import("../src/store.ts"),
  config: await import("../src/config.ts"),
  conn: await import("../src/connection.ts"),
};

const INFO = {
  t: "pvp",
  rank: { pontos: 745, pico: 745, vitorias: 20, derrotas: 18, partidas: 38, tierId: "ouro", divisaoNum: "II",
    de: 700, ate: 800, progresso: 0.45 },
  posicao: null, totalClassificados: 13509,
  time: [11, 12, 13], historico: [{ id: 5, oponente: "Rival", delta: 10, venci: true, criadoEm: "2026-11-14T19:33:33Z" }],
  fila: { na: false, desde: 0, tamanho: 6386, cooldownMs: 0 },
  regras: { nivelMin: 150, posicionamento: 5, entrePartidasMs: 20000 },
};

const TYRANITAR = { pokeId: 248, name: "Tyranitar", baseHp: 100, baseAtk: 134, baseDef: 110, baseSpAtk: 95, baseSpDef: 100,
  baseSpeed: 61, type1: "ROCK", type2: "DARK",
  attacks: [{ name: "Rock Throw", power: 96, type: "ROCK", category: "PHYSICAL", cooldownMs: 29100, learnLevel: 1 },
    { name: "Crumbling Rain", power: 600, type: "ROCK", category: "PHYSICAL", cooldownMs: 60000, learnLevel: 1 }] };
const TYR_PK = { id: 3289961, speciesId: 248, level: 2064, quality: 1.711, potencia: 1, shiny: false, refino: { atk: 1 },
  ivs: { hp: 17, atk: 23, def: 20, spAtk: 28, spDef: 32, speed: 32 },
  stats: { hp: 4607, atk: 5741, def: 4758, spAtk: 4789, spDef: 5202, speed: 4297 } };

function sp(pid: number, name: string, hp: number, atk: number, df: number, spa: number, spd: number, spe: number,
  evolves = 0, level = 0, look: number | null = null): Dict {
  return { pokeId: pid, name, baseHp: hp, baseAtk: atk, baseDef: df, baseSpAtk: spa, baseSpDef: spd,
    baseSpeed: spe, evolvesToId: evolves, evolveLevel: level, looktype: look || 60000 + pid, type1: "GRASS", type2: null,
    attacks: [] };
}
const TURTWIG = sp(387, "Turtwig", 55, 68, 64, 45, 55, 31, 388, 18);
const GROTLE = sp(388, "Grotle", 75, 89, 85, 55, 65, 36, 389, 32);
const TORTERRA = sp(389, "Torterra", 95, 109, 105, 75, 85, 56);
const TURT_PK = { id: 1, speciesId: 387, nome: "Turtwig", level: 20, quality: 1.377, potencia: 1, shiny: true,
  ivs: { hp: 31, atk: 31, def: 24, spAtk: 11, spDef: 32, speed: 24 }, refino: {},
  stats: { hp: 95, atk: 100, def: 80, spAtk: 40, spDef: 90, speed: 50 } };

class FakeWS {
  sent: Dict[] = [];
  async send(raw: string) {
    this.sent.push(JSON.parse(raw));
  }
}

let vault: Vault;
beforeAll(async () => {
  let header: VaultHeader | null = null;
  vault = new Vault({ loadHeader: () => header, saveHeader: (h) => (header = h) });
  await vault.initialize("senha-forte-123");
});

/** Catálogo falso em cache por 1 h. */
function fakeCatalog(species: Dict[]) {
  Object.assign(M.actions._catalog, { exp: Infinity, compact: {}, full: new Map(species.map((s) => [s.pokeId, s])) });
}
afterEach(() => {
  for (const k of Object.keys(M.actions._catalog)) delete M.actions._catalog[k];
});

function bindWs(conn: any, ws: FakeWS) {
  conn._activeWs = ws;
  conn.hunt._ws = ws;
  conn.pvp.bind(ws);
}

function makeEnv() {
  const store = new M.store.Store(":memory:", plainBox);
  const conns = new Map<number, any>();
  const settings = { wsUrl: M.config.DEFAULT_WS_URL, externalLoginCodes: new Set<number>(), accounts: [] };
  const mgr: Dict = {
    get: (id: number) => conns.get(id) ?? null,
    connections: () => [...conns.keys()].sort((a, b) => a - b).map((k) => conns.get(k)),
    fichas: new M.sheet.PublicFichas(),
  };
  const accId: number = store.addAccount({ nick: "Ash", token: TOKEN, device_id: "dev-12345678" });
  const conn = new M.conn.AccountConnection(M.config.buildAccountConfig(store.getAccount(accId)), settings);
  conn.onFicha = (c: unknown, msg: Dict) => mgr.fichas.handleFrame(c, msg);
  conns.set(conn.acc.index, conn);
  conn.state = M.conn.State.ONLINE;
  bindWs(conn, new FakeWS());
  Object.assign(conn.estado, { level: 300, pokemons: [{ id: 11, nome: "Pikachu", level: 50, looktype: 1 }] });
  conn.pvp.handleFrame(INFO);
  const auth = new M.auth.Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  M.team.registerPvpTeamRoutes(router, mgr);
  M.sheet.registerPokemonSheetRoutes(router, mgr);
  return { c: new TestClient(router), conn, accId, mgr };
}

describe("pvp team api", () => {
  it("team save waits for the game", async () => {
    const { c, conn, accId } = makeEnv();
    conn.estado.pokemons = [11, 12].map((i) => ({ id: i, nome: `P${i}`, level: 200, speciesId: 1, tipos: [] }));
    class Reply extends FakeWS {
      override async send(raw: string) {
        await super.send(raw);
        conn.pvp.handleFrame({ t: "pvp", timeSalvo: [11, 12], casasSalvas: { "11": 2, "12": 3 } });
      }
    }
    const ws = new Reply();
    bindWs(conn, ws);
    const r = await c.post(`/api/pvp/${accId}/team`, { json: { ids: [11, 12], casas: { "11": 2 } } });
    expect(r.status).toBe(200);
    expect(r.body.casas["11"]).toBe(2);
    const sent = ws.sent.filter((f) => f.t === "pvp.time.salvar")[0]!;
    expect(sent.pokemonIds).toEqual([11, 12]);
    expect(new Set(Object.keys(sent.casas))).toEqual(new Set(["11", "12"]));
    const bad = await c.post(`/api/pvp/${accId}/team`, { json: { ids: [11, 999] } });
    expect(bad.status).toBe(400);
  });

  it("team save reports the game's refusal", async () => {
    const { c, conn, accId } = makeEnv();
    conn.estado.pokemons = [{ id: 11, nome: "P", level: 200, speciesId: 1 }];
    class Refuse extends FakeWS {
      override async send(raw: string) {
        await super.send(raw);
        conn.pvp.handleFrame({ t: "pvp", recusa: { msg: "Nível baixo demais." } });
      }
    }
    bindWs(conn, new Refuse());
    const r = await c.post(`/api/pvp/${accId}/team`, { json: { ids: [11] } });
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("Nível baixo demais.");
  });

  it("team routes reject offline accounts and too many ids", async () => {
    const { c, conn, accId } = makeEnv();
    expect((await c.post(`/api/pvp/${accId}/team`, { json: { ids: [1, 2, 3, 4, 5, 6] } })).status).toBe(422);
    conn.state = M.conn.State.DISCONNECTED;
    expect((await c.post(`/api/pvp/${accId}/team`, { json: { ids: [11] } })).body).toEqual({ error: "Conta offline.", code: "offline" });
    expect((await c.get("/api/pvp/99/roster")).status).toBe(404);
  });

  it("roster filters and sorts", async () => {
    const { c, conn, accId } = makeEnv();
    fakeCatalog([TYRANITAR]);
    conn.estado.pokemons = [
      { ...TYR_PK, nome: "Tyranitar", tipos: ["ROCK", "DARK"], slot: 1 },
      { ...TYR_PK, id: 2, nome: "Pequeno", level: 50, tipos: ["ROCK"], slot: null, stats: {}, ivs: {}, shiny: true },
    ];
    const r = (await c.get(`/api/pvp/${accId}/roster?ord=poder`)).body;
    expect(r.total).toBe(2);
    expect(r.items[0].name).toBe("Tyranitar");
    expect(r.items[0].pvpPower).toBe(82354);
    expect((await c.get(`/api/pvp/${accId}/roster?shiny=true`)).body.total).toBe(1);
    expect((await c.get(`/api/pvp/${accId}/roster?local=colecao`)).body.items[0].name).toBe("Pequeno");
    expect((await c.get(`/api/pvp/${accId}/roster?q=dark`)).body.total).toBe(1);
  });

  it("team view and species/pokemon sheets", async () => {
    const { c, conn, accId } = makeEnv();
    fakeCatalog([TYRANITAR]);
    conn.estado.pokemons = [{ ...TYR_PK, id: 11, nome: "Tyranitar" }];
    const v = (await c.get(`/api/pvp/${accId}/team-view`)).body;
    expect(v.ids).toEqual([11]); // 12 e 13 não são da conta
    expect(Object.keys(v.casas)).toEqual(["11"]);
    expect(v.members[0].inTeam).toBe(true);
    const s = (await c.get(`/api/pvp/species/248?account=${accId}`)).body;
    expect(s.species.pokeId).toBe(248);
    expect((await c.get("/api/pvp/species/1")).status).toBe(404);
    const p = (await c.get(`/api/pvp/${accId}/pokemon/11`)).body;
    expect(p.pvpPower).toBe(82354);
    expect((await c.get(`/api/pvp/${accId}/pokemon/12`)).status).toBe(404);
  });

  // ------------------------------------------------- ficha de Pokémon de outros (mercado, chat)
  it("sheet from a market pokemon", async () => {
    const { c } = makeEnv();
    fakeCatalog([TYRANITAR]);
    const r = await c.post("/api/pokemon/sheet", { json: { pokemon: { ...TYR_PK, nome: "Tyranitar", dono: "Rival" } } });
    const d = r.body;
    expect(r.status).toBe(200);
    expect([d.pvpPower, d.owner, d.species.pokeId]).toEqual([82354, "Rival", 248]);
    expect(d.pokedex).toEqual({ defeated: null, captured: null }); // o Pokédex é da conta, não do dono do Pokémon
    const withPrice = (await c.post("/api/pokemon/sheet",
      { json: { pokemon: TYR_PK, listing: { id: 4, price: 900, currency: "orb", qty: 1 } } })).body;
    expect(withPrice.listing).toEqual({ id: 4, price: 900, currency: "orb", qty: 1 });
    expect("listing" in d).toBe(false);
    expect((await c.post("/api/pokemon/sheet", { json: { pokemon: { id: 1 } } })).status).toBe(422);
  });

  it("sheet of a species missing from the catalog keeps the shape", async () => {
    const { c } = makeEnv();
    fakeCatalog([TYRANITAR]);
    const d = (await c.post("/api/pokemon/sheet",
      { json: { pokemon: { ...TYR_PK, speciesId: 9999, nome: "Mega Garchomp" } } })).body;
    expect(d.species).toBeNull();
    expect(d.bases).toBeNull();
    expect(d.evolution).toEqual({ prev: null, next: null, level: 0, prevLevel: 0 });
    expect(d.foundIn).toEqual([]);
    expect(d.pokedex.captured).toBeNull();
  });

  it("sheet without species id falls back to the name", async () => {
    const { c } = makeEnv();
    fakeCatalog([TYRANITAR]);
    const { speciesId: _drop, ...rest } = TYR_PK;
    const d = (await c.post("/api/pokemon/sheet", { json: { pokemon: { ...rest, nome: "Tyranitar" } } })).body;
    expect(d.species.pokeId).toBe(248);
    expect(d.pokemon.speciesId).toBe(248);
  });

  it("public pokemon is asked to the game once and cached", async () => {
    const { c, conn } = makeEnv();
    fakeCatalog([TYRANITAR]);
    const asked: Dict[] = [];
    class Reply extends FakeWS {
      override async send(raw: string) {
        await super.send(raw);
        const frame = JSON.parse(raw);
        if (frame.t === "chat.verPokemon") {
          asked.push(frame);
          conn.onFicha(conn, { t: "ranking.ficha", pokemon: { ...TYR_PK, id: 777, nome: "Tyranitar" } });
        }
      }
    }
    bindWs(conn, new Reply());
    const r = await c.get("/api/pokemon/public?nick=Bob&pid=777");
    expect(r.status).toBe(200);
    expect(r.body.pokemon.id).toBe(777);
    expect(r.body.owner).toBe("Bob");
    expect(asked).toEqual([{ t: "chat.verPokemon", nick: "Bob", pokemonId: 777 }]);
    expect((await c.get("/api/pokemon/public?nick=Bob&pid=777")).status).toBe(200);
    expect(asked.length).toBe(1); // segunda abertura vem do cache
    expect((await c.get("/api/pokemon/public?nick=Bob")).status).toBe(400);
  });

  it("public pokemon times out with a clear message", async () => {
    const { c, mgr } = makeEnv();
    mgr.fichas.waitS = 0.05;
    const r = await c.get("/api/pokemon/public?nick=Bob&pid=888");
    expect(r.status).toBe(504);
    expect(r.body.error).toContain("vendido ou liberado");
  });

  it("public pokemon of my own account uses the full sheet", async () => {
    const { c, conn } = makeEnv();
    fakeCatalog([TYRANITAR]);
    conn.estado.eu = { nick: "Ash" };
    conn.estado.pokemons = [{ ...TYR_PK, id: 5, nome: "Tyranitar" }];
    const r = await c.get("/api/pokemon/public?nick=ash&pid=5");
    expect(r.status).toBe(200);
    expect(r.body.pokedex).not.toBeNull();
    expect(r.body.pvpPower).toBe(82354);
  });

  it("listing sheet reads the ad from the market", async () => {
    const { c, conn } = makeEnv();
    fakeCatalog([TYRANITAR]);
    Object.defineProperty(conn.market, "online", { get: () => true, configurable: true });
    const ads: Record<number, Dict> = {
      1: { id: 1, estado: "aberto", tipo: "pokemon", vendedor: "Dona", preco: 8000, moeda: "orb", qtd: 1,
        pokemonId: 31, ficha: { ...TYR_PK, id: null, nome: "Tyranitar" } },
      2: { id: 2, estado: "aberto", tipo: "item", itemId: 5, ficha: {} },
      3: { id: 3, estado: "vendido", tipo: "pokemon", ficha: { ...TYR_PK } },
    };
    conn.market.anuncio = async (lid: number) => ({ t: "market", aba: "anuncio", id: lid, anuncio: ads[lid] ?? null });
    const d = (await c.get("/api/pokemon/listing/1")).body;
    expect([d.owner, d.pokemon.id, d.listing.price, d.pvpPower]).toEqual(["Dona", 31, 8000, 82354]);
    expect((await c.get("/api/pokemon/listing/2")).body.code).toBe("item");
    const gone = await c.get("/api/pokemon/listing/3");
    expect(gone.status).toBe(404);
    expect(gone.body.code).toBe("gone");
    expect((await c.get("/api/pokemon/listing/99")).status).toBe(404);
  });

  it("lists use the shiny look", async () => {
    const { c, conn, accId } = makeEnv();
    fakeCatalog([TYRANITAR]);
    conn.estado.pokemons = [{ ...TYR_PK, id: 9, nome: "Tyranitar", shiny: true, looktype: 60248, lookShiny: 70248, tipos: [] }];
    const row = (await c.get(`/api/pvp/${accId}/roster`)).body.items[0];
    expect(row.looktype).toBe(70248);
  });

  it("sheet payload carries the calculator", async () => {
    const { c } = makeEnv();
    fakeCatalog([TURTWIG, GROTLE, TORTERRA]);
    const d = (await c.post("/api/pokemon/sheet", { json: { pokemon: TURT_PK } })).body;
    expect(d.calc.nota).toBe(6.338);
    expect(d.calc.finais[0].name).toBe("Torterra");
    const bad = (await c.post("/api/pokemon/sheet", { json: { pokemon: { ...TURT_PK, ivs: {}, speciesId: 999 } } })).body;
    expect(bad.calc).toBeNull();
  });
});
