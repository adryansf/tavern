/**
 * Rotas de ações (/api/actions/*) com a conexão real do projeto, sem rede.
 * No lugar do AccountManager usamos um gerenciador mínimo (get/connections).
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Router, Vault, plainBox, type Dict, type VaultHeader } from "@tavern/core";
import { TestClient } from "./helpers/client.ts";

// Arquivos de estado vão para uma pasta temporária (nunca tocam nos dados reais).
const TMP = mkdtempSync(join(tmpdir(), "pokeidle-tests-"));
process.env.SESSION_FILE = join(TMP, "session_state.json");
process.env.DAILY_FILE = join(TMP, "daily_state.json");

const TOKEN = "tok_" + "z".repeat(30);

const M: Dict = {
  api: await import("../src/api/actions-api.ts"),
  auth: await import("../src/auth.ts"),
  store: await import("../src/store.ts"),
  config: await import("../src/config.ts"),
  conn: await import("../src/connection.ts"),
  hunt: await import("../src/hunt.ts"),
  telemetry: await import("../src/telemetry.ts"),
};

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

interface Env {
  c: TestClient;
  conn: any;
  accId: number;
  store: any;
}

const saved = { ...({} as Dict) };
afterEach(() => {
  Object.assign(M.api._tun, saved);
});

function makeEnv(): Env {
  Object.assign(saved, M.api._tun);
  const store = new M.store.Store(":memory:", plainBox);
  const conns = new Map<number, any>();
  const settings = { wsUrl: M.config.DEFAULT_WS_URL, externalLoginCodes: new Set<number>(), accounts: [] };
  // AccountManager mínimo: conexão real do projeto, mas sem rede.
  const mgr = {
    get: (id: number) => conns.get(id) ?? null,
    connections: () => [...conns.keys()].sort((a, b) => a - b).map((k) => conns.get(k)),
  };
  const accId: number = store.addAccount({
    nick: "Ash", token: TOKEN, device_id: "dev-12345678",
    options: { auto_potion: true, auto_ball_restock: true },
  });
  const conn = new M.conn.AccountConnection(M.config.buildAccountConfig(store.getAccount(accId)), settings);
  conns.set(conn.acc.index, conn);
  conn.state = M.conn.State.ONLINE;
  conn.hunt._ws = new FakeWS();
  conn.shop._ws = conn.hunt._ws; // mesmo "socket": o que o shop envia cai na mesma lista
  // A conexão envia comandos (e decide `canSend`) pelo socket ativo.
  conn._activeWs = conn.hunt._ws;
  Object.assign(conn.estado, {
    level: 300, huntSlug: "shellder", balls: { "1": 50, "4": 0 }, items: { "200": 9 },
    automation: { autoPotion: true, potionIds: [200], ballIds: [1], hpLimiar: 0.4, lootTravado: [7] },
  });
  conn.hunts.push(
    { slug: "shellder", nome: "Shellder", area: "kanto", nivel: 30,
      especies: [{ pokeId: 90, nome: "Shellder", pontos: 15 }], totalSpawns: 15, pixel: [1, 2] },
    { slug: "lapras", nome: "Lapras", area: "outland", nivel: 150, especies: [], totalSpawns: 5 },
  );
  conn.hunt.session = new M.hunt.HuntSession("shellder");
  const auth = new M.auth.Auth(store, vault);
  const router = new Router();
  router.use(auth.middleware());
  M.api.registerActionRoutes(router, mgr, store);
  return { c: new TestClient(router), conn, accId, store };
}

const sent = (conn: any): Dict[] => conn.hunt._ws.sent;
const wait = (s: number) => new Promise((r) => setTimeout(r, s * 1000));

describe("actions api", () => {
  it("hunts catalog", async () => {
    const { c } = makeEnv();
    const j = (await c.get("/api/hunts")).body;
    expect(j.account).toBe("acc1");
    expect(j.level).toBe(300);
    expect(j.current).toBe("shellder");
    expect(j.hunts.map((h: Dict) => h.slug)).toEqual(["shellder", "lapras"]);
    expect(j.hunts[0].especies[0].nome).toBe("Shellder");
  });

  it("select hunt confirmed by game event", async () => {
    const { c, conn, accId } = makeEnv();
    M.api._tun.HUNT_CONFIRM_TIMEOUT_S = 1.0;
    conn.hunt.session = new M.hunt.HuntSession("lapras"); // o jogo já confirmou (k:"hunt")
    const r = (await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } })).body;
    expect(r).toEqual({ ok: true, confirmed: true, slug: "lapras", autoHuntOff: false });
    expect(sent(conn)).toEqual([{ t: "hunt.select", slug: "lapras" }]);
  });

  it("manual hunt switch pins hunt and disables auto hunt", async () => {
    // Sem isso o Auto-Hunt desfazia a troca feita no Mapa em até 20 s.
    const { c, conn, accId, store } = makeEnv();
    M.api._tun.HUNT_CONFIRM_TIMEOUT_S = 0.25;
    conn.acc = { ...conn.acc, autoBestHunt: true };
    const r = (await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } })).body;
    expect(r.autoHuntOff).toBe(true);
    expect(conn.acc.autoBestHunt).toBe(false);
    expect(conn.acc.huntSlug).toBe("lapras");
    const opts = store.getAccount(accId).options;
    expect(opts.auto_best_hunt).toBe(false);
    expect(opts.hunt_slug).toBe("lapras");
  });

  it("select hunt not confirmed when game ignores", async () => {
    const { c, accId } = makeEnv();
    M.api._tun.HUNT_CONFIRM_TIMEOUT_S = 0.5;
    const r = (await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } })).body;
    expect(r.ok).toBe(true);
    expect(r.confirmed).toBe(false);
  });

  it("select hunt rejects unknown and offline", async () => {
    const { c, conn, accId } = makeEnv();
    expect((await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "nao-existe" } })).status).toBe(400);
    conn.state = M.conn.State.DISCONNECTED;
    expect((await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } })).status).toBe(409);
    expect((await c.post("/api/accounts/99/hunt", { json: { slug: "lapras" } })).status).toBe(404);
  });

  it("equip ball sends full automation and buys when empty", async () => {
    const { c, conn, accId, store } = makeEnv();
    const r = (await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "ball", id: 4 } })).body;
    expect(r.ok && r.stock === 0 && r.willBuy === true && r.buyable === true).toBe(true);
    const auto = sent(conn).filter((m) => m.t === "auto.set")[0]!;
    // só ballIds muda; o resto da automação segue como o jogo mandou
    expect(auto.ballIds).toEqual([4]);
    expect(auto.potionIds).toEqual([200]);
    expect(auto.lootTravado).toEqual([7]);
    expect(auto.hpLimiar).toBe(0.4);
    // a reposição automática comprou a bola escolhida (sem estoque)
    const buys = sent(conn).filter((m) => m.t === "shop.buy");
    expect(buys.length).toBe(1); // só a bola, não a poção
    expect(buys[0]!.kind).toBe("ball");
    expect(buys[0]!.id).toBe(4);
    expect(conn.acc.ballId).toBe(4);
    expect(store.getAccount(accId).options.ball_id).toBe(4);
  });

  it("equip potion with stock does not buy", async () => {
    const { c, conn, accId } = makeEnv();
    conn.estado.items["202"] = 5000;
    const r = (await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "potion", id: 202 } })).body;
    expect(r.ok).toBe(true);
    expect(r.willBuy).toBe(false);
    expect(sent(conn).filter((m) => m.t === "shop.buy")).toEqual([]);
    expect(conn.acc.potionId).toBe(202);
  });

  it("equip beast ball is not buyable", async () => {
    const { c, accId } = makeEnv();
    const r = (await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "ball", id: 5 } })).body;
    expect(r.ok).toBe(true);
    expect(r.buyable).toBe(false);
    expect(r.willBuy).toBe(false);
  });

  it("equip rejects invalid item", async () => {
    const { c, accId } = makeEnv();
    expect((await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "ball", id: 99 } })).status).toBe(400);
    expect((await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "potion", id: 1 } })).status).toBe(400);
  });

  it("snapshot lists equip options", () => {
    const { conn } = makeEnv();
    const opts = M.telemetry.accountSnapshot(conn).equipped.options;
    expect(new Set(opts.ball.map((o: Dict) => o.id))).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(opts.potion.map((o: Dict) => o.id)).toContain(70070);
  });

  it("compact creatures", () => {
    const raw = { creatures: [{ pokeId: 1, name: "Bulbasaur", type1: "GRASS", type2: "POISON",
      loot: [{ name: "Leaf", chance: 5 }] }, { name: "sem id" }] };
    expect(M.api.compactCreatures(raw)).toEqual({ "1": { n: "Bulbasaur", t: ["GRASS", "POISON"], l: ["Leaf"], lk: null } });
  });

  // ------------------------------------------------------------ fila de hunt (trava de combate)
  const lock = (conn: any, ms: number) => {
    conn.market.clockOffsetMs = 0;
    conn.estado.centroLivreEm = Date.now() + ms;
  };

  it("hunt in combat is queued not sent", async () => {
    const { c, conn, accId } = makeEnv();
    lock(conn, 5000);
    const r = (await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } })).body;
    expect(r.queued).toBe(true);
    expect(r.confirmed).toBe(false);
    expect(r.waitMs > 0 && r.waitMs <= 5000).toBe(true);
    expect(conn.pendingHunt).toBe("lapras");
    expect(sent(conn)).toEqual([]); // nada enviado enquanto a trava dura
    const snap = M.telemetry.accountSnapshot(conn);
    expect(snap.huntPending).toEqual({ slug: "lapras", name: "Lapras" });
    expect(snap.combatLockMs).toBeGreaterThan(0);
  });

  it("queue can be cancelled", async () => {
    const { c, conn, accId } = makeEnv();
    lock(conn, 5000);
    await c.post(`/api/accounts/${accId}/hunt`, { json: { slug: "lapras" } });
    expect((await c.delete(`/api/accounts/${accId}/hunt/queue`)).body).toEqual({ ok: true });
    expect(conn.pendingHunt).toBeNull();
  });

  it("queue sends when lock ends and clears on confirmation", async () => {
    const { conn } = makeEnv();
    lock(conn, 600);
    conn.queueHunt("lapras");
    const ac = new AbortController();
    const task = conn._huntQueueLoop(ac.signal).catch(() => {});
    await wait(0.3);
    expect(sent(conn)).toEqual([]); // ainda em combate
    await wait(0.8);
    expect(sent(conn)).toEqual([{ t: "hunt.select", slug: "lapras" }]); // trava acabou: enviou
    conn.hunt.session = new M.hunt.HuntSession("lapras"); // o jogo confirmou (k:"hunt")
    await wait(0.6);
    ac.abort();
    await task;
    expect(conn.pendingHunt).toBeNull();
    expect(sent(conn).length).toBe(1); // não reenviou depois de confirmado
  });

  it("queue waits again if a new hit restarts the lock", async () => {
    const { conn } = makeEnv();
    lock(conn, 400);
    conn.queueHunt("lapras");
    const ac = new AbortController();
    const task = conn._huntQueueLoop(ac.signal).catch(() => {});
    await wait(0.2);
    lock(conn, 1500); // novo hit: a contagem reinicia
    await wait(0.9);
    expect(sent(conn)).toEqual([]); // não trocou enquanto havia trava
    ac.abort();
    await task;
  });

  it("merge catalog inherits sprites and remaps outland", () => {
    const base = { creatures: [
      { pokeId: 148, name: "Dragonair", type1: "DRAGON", looktype: 25 },
      { pokeId: 94, name: "Gengar", type1: "GHOST", type2: "POISON", looktype: 5 },
      { pokeId: 10501, name: "Brave Blastoise", type1: "WATER", looktype: 1 }, // id antigo do espelho
    ] };
    const novos = { creatures: [
      { pokeId: 2002, name: "Ancient Dragonair", type1: "DRAGON", looktype: 1 }, // variante Outland
      { pokeId: 13094, name: "Gengar de Orre", type1: "GHOST", looktype: 1 }, // clone de Orre
    ] };
    const lab = { patches: [{ pokeId: 148, looktype: 60148 }, { pokeId: 94, looktype: 60094 }] };
    const out = M.api.mergeCatalog([base, novos], lab);
    expect(out["148"].lk).toBe(60148); // patch do lab
    expect(out["2002"].lk).toBe(60148); // Outland herda do Dragonair
    expect(out["2002"].t).toEqual(["DRAGON"]);
    expect(out["13094"].lk).toBe(60094); // Orre herda do nacional (13094 - 13000)
    expect("2001" in out).toBe(true); // espelho antigo foi normalizado
    expect("10501" in out).toBe(false);
  });

  it("queue survives a failed send", async () => {
    const { conn } = makeEnv();
    conn.market.clockOffsetMs = 0;
    conn.estado.centroLivreEm = 0;
    const calls: number[] = [];
    class FlakyWS extends FakeWS {
      override async send(raw: string) {
        calls.push(1);
        if (calls.length === 1) throw new Error("caiu");
        await super.send(raw);
      }
    }
    conn.hunt._ws = new FlakyWS();
    conn._activeWs = conn.hunt._ws;
    conn.queueHunt("lapras");
    const ac = new AbortController();
    const task = conn._huntQueueLoop(ac.signal).catch(() => {});
    await wait(1.8);
    ac.abort();
    await task;
    expect(sent(conn)[0]).toEqual({ t: "hunt.select", slug: "lapras" }); // a fila sobreviveu e reenviou
  });

  it("reset session zeroes time and items", async () => {
    const { c, conn, accId } = makeEnv();
    conn.sessionStarted = 1000.0;
    conn.sessionItems.gained.key = 7;
    conn.balls.caught = 3;
    const r = await c.post("/api/session/reset");
    expect(r.status).toBe(200);
    expect(r.body.reset).toEqual([`acc${accId}`]);
    expect(conn.sessionStarted).toBeGreaterThan(1000.0);
    expect(Object.values(conn.sessionItems.gained).every((v) => v === 0)).toBe(true);
    expect(conn.balls.caught).toBe(0);
    expect(conn.sessionStore.get(conn._sessionKey).gained.key).toBe(0); // persistido: sobrevive a reinício
    expect((await c.post("/api/session/reset?account=99")).status).toBe(404);
  });

  it("pokemon sheet for hunt calculator", async () => {
    const { c, conn, accId } = makeEnv();
    expect((await c.get(`/api/accounts/${accId}/sheet`)).status).toBe(409); // sem Pokémon equipado
    Object.assign(conn.estado, { activeId: 5, pokemons: [{
      id: 5, speciesId: 212, nome: "Scizor", level: 100, quality: 1.796, potencia: 3, shiny: false,
      stats: { hp: 188, atk: 264, def: 190, spAtk: 202, spDef: 218, speed: 175 },
      ivs: { hp: 14, atk: 10, def: 4, spAtk: 30, spDef: 22, speed: 13 } }] });
    const j = (await c.get(`/api/accounts/${accId}/sheet`)).body;
    expect(j.speciesId).toBe(212);
    expect(j.stats.atk).toBe(264);
    expect(j.trainerLevel).toBe(300);
    expect(j.potencia).toBe(3);
    expect((await c.get("/api/accounts/99/sheet")).status).toBe(404);
  });

  it("hunts catalog lists outland tiers", async () => {
    const { c, conn } = makeEnv();
    conn.estado.level = 1500;
    conn.estado.outlandTier = 2;
    const j = (await c.get("/api/hunts")).body;
    expect(j.outland.tiers.map((t: Dict) => t.tier)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(j.outland.tier).toBe(2);
  });

  it("select outland tier confirmed by game state", async () => {
    const { c, conn, accId } = makeEnv();
    M.api._tun.HUNT_CONFIRM_TIMEOUT_S = 1.0;
    Object.assign(conn.estado, { level: 1500, outlandTier: 2 }); // o jogo já confirmou (estado.outlandTier)
    const r = (await c.post(`/api/accounts/${accId}/outland-tier`, { json: { tier: 2 } })).body;
    expect(r).toEqual({ ok: true, confirmed: true, tier: 2 });
    expect(sent(conn)).toEqual([{ t: "outland.tier", tier: 2 }]);
  });

  it("select outland tier not confirmed and rejections", async () => {
    const { c, conn, accId } = makeEnv();
    M.api._tun.HUNT_CONFIRM_TIMEOUT_S = 0.5;
    Object.assign(conn.estado, { level: 1500, outlandTier: 1 });
    expect((await c.post(`/api/accounts/${accId}/outland-tier`, { json: { tier: 2 } })).body.confirmed).toBe(false);
    const r = await c.post(`/api/accounts/${accId}/outland-tier`, { json: { tier: 8 } });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("36000"); // nível de treinador insuficiente
    expect((await c.post(`/api/accounts/${accId}/outland-tier`, { json: { tier: 99 } })).status).toBe(400);
    conn.state = M.conn.State.DISCONNECTED;
    expect((await c.post(`/api/accounts/${accId}/outland-tier`, { json: { tier: 1 } })).status).toBe(409);
  });

  it("snapshot reports map and outland tier", () => {
    const { conn } = makeEnv();
    expect(M.telemetry.accountSnapshot(conn).map).toEqual({ region: "kanto", label: "Kanto", outland: null });
    Object.assign(conn.estado, { level: 2500, outlandTier: 3 });
    conn.hunt.session = new M.hunt.HuntSession("lapras");
    const m = M.telemetry.accountSnapshot(conn).map;
    expect(m.region).toBe("outland");
    expect(m.label).toBe("Outland 3");
    expect(m.outland).toEqual({ tier: 3, label: "Outland 3", mult: 1.5 });
  });

  it("manual pause and resume", async () => {
    const { c, conn, accId } = makeEnv();
    const r = await c.post(`/api/accounts/${accId}/pause`, { json: { paused: true } });
    expect(r.status).toBe(200);
    // Fora do Centro, a pausa primeiro manda a conta ao Pokécentro e só desconecta quando ela chega lá.
    expect(r.body).toEqual({ ok: true, paused: true, state: "ONLINE" });
    expect(conn._pauseDisconnectWhenCenter).toBe(true);
    expect(sent(conn).map((m) => m.t)).toEqual(["centro.ir"]);
    const snap = M.telemetry.accountSnapshot(conn);
    expect(snap.paused).toBe(true);
    expect(snap.state).toBe("ONLINE");

    const r2 = await c.post(`/api/accounts/${accId}/pause`, { json: { paused: false } });
    expect(r2.status).toBe(200);
    expect(r2.body.paused).toBe(false);
    expect(conn.manualPaused).toBe(false);
  });

  it("live endpoint returns slots and events", async () => {
    const { c, conn, accId } = makeEnv();
    Object.assign(conn.estado, {
      activeId: 5,
      pokemons: [{ id: 5, speciesId: 212, nome: "Scizor", level: 100, hp: 800, maxHp: 1000, shiny: false }],
    });
    conn.hunt.handleFrame({ t: "batalha", ev: [
      { k: "ataque", slot: 1, atacante: "Scizor", alvo: "Shellder",
        golpe: "Bullet Punch", dano: 450, hpAlvo: 550, hpMaxAlvo: 1000, level: 35 },
      { k: "morte", quem: "selvagem", slot: 2, nome: "Shellder", xp: 1200, ouro: 150,
        drops: [{ nome: "Pearl", qtd: 1 }], shiny: true },
    ] });
    const r = await c.get(`/api/accounts/${accId}/live`);
    expect(r.status).toBe(200);
    const data = r.body;
    expect(data.nick).toBe("Ash");
    expect(data.paused).toBe(false);
    expect(data.pokemon.name).toBe("Scizor");
    expect(data.pokemon.hp).toBe(800);
    expect(data.slots.length).toBe(2);
    const s1 = data.slots.find((s: Dict) => s.slot === 1);
    const s2 = data.slots.find((s: Dict) => s.slot === 2);
    expect(s1.state).toBe("fighting");
    expect(s1.hp).toBe(550);
    expect(s1.lastDamage).toBe(450);
    expect(s2.state).toBe("corpse");
    expect(s2.shiny).toBe(true);
    expect(s2.drops).toEqual([{ name: "Pearl", qty: 1 }]);
    expect(data.events.length).toBeGreaterThanOrEqual(2);
  });

  it("validation errors answer 422 with a detail list", async () => {
    const { c, accId } = makeEnv();
    const r = await c.post(`/api/accounts/${accId}/equip`, { json: { kind: "rock", id: 1 } });
    expect(r.status).toBe(422);
    expect(Array.isArray(r.body.detail)).toBe(true);
    expect((await c.post("/api/accounts/abc/hunt", { json: { slug: "x" } })).status).toBe(422);
  });

  it("automation patch tolerates null estado.automation and creatures uses lowercase cache-control", async () => {
    const { c, conn, accId } = makeEnv();
    conn.estado.automation = null;
    const r = await c.post(`/api/accounts/${accId}/automation`, { json: { gameAutoPotion: false } });
    expect(r.status).toBe(200);
    expect(r.body.automation.gameAutoPotion).toBe(false);

    Object.assign(M.api._catalog, { exp: Infinity, compact: { "1": { n: "Bulbasaur", t: ["GRASS"], l: [], lk: 1 } }, full: new Map() });
    try {
      const cr = await c.get("/api/creatures");
      expect(cr.status).toBe(200);
      expect(cr.headers["cache-control"]).toBe("max-age=3600");
      expect("Cache-Control" in cr.headers).toBe(false);
    } finally {
      for (const k of Object.keys(M.api._catalog)) delete M.api._catalog[k];
    }
  });

  describe("team management and single sell", () => {
    const team = (conn: any) => Object.assign(conn.estado, {
      activeId: 1,
      pokemons: [
        { id: 1, nome: "A", slot: 0 }, { id: 2, nome: "B", slot: 1 },
        { id: 3, nome: "C", slot: null }, { id: 4, nome: "D", slot: null, starter: true },
        { id: 5, nome: "E", slot: null },
      ],
      automation: { pokemonTravado: [5] },
    });
    // O "jogo" falso aplica team.move / shop.sellPokemon / team.active no estado ao receber o frame.
    const fakeGame = (conn: any) => {
      const ws = conn.hunt._ws;
      const orig = ws.send.bind(ws);
      ws.send = async (raw: string) => {
        await orig(raw);
        const m = JSON.parse(raw);
        const pks = conn.estado.pokemons;
        if (m.t === "team.move") pks.find((p: Dict) => p.id === m.pokemonId).slot = m.slot;
        if (m.t === "team.active") conn.estado.activeId = m.pokemonId;
        if (m.t === "shop.sellPokemon") conn.estado.pokemons = pks.filter((p: Dict) => p.id !== m.pokemonId);
      };
    };

    it("adds to a free slot and refuses an occupied one", async () => {
      const { c, conn, accId } = makeEnv();
      team(conn);
      fakeGame(conn);
      const r = await c.post(`/api/accounts/${accId}/team/move`, { json: { pokemonId: 3, slot: 2 } });
      expect(r.body).toEqual({ ok: true, confirmed: true, pokemonId: 3, slot: 2 });
      expect(sent(conn)).toEqual([{ t: "team.move", pokemonId: 3, slot: 2 }]);
      expect((await c.post(`/api/accounts/${accId}/team/move`, { json: { pokemonId: 5, slot: 0 } })).status).toBe(409);
      expect((await c.post(`/api/accounts/${accId}/team/move`, { json: { pokemonId: 5, slot: 7 } })).status).toBe(400);
    });

    it("removing the active switches active first", async () => {
      const { c, conn, accId } = makeEnv();
      team(conn);
      fakeGame(conn);
      const r = await c.post(`/api/accounts/${accId}/team/move`, { json: { pokemonId: 1, slot: null } });
      expect(r.body.confirmed).toBe(true);
      expect(sent(conn).map((m) => m.t)).toEqual(["team.active", "team.move"]);
      expect(conn.estado.activeId).toBe(2);
      // o último da equipe não sai
      expect((await c.post(`/api/accounts/${accId}/team/move`, { json: { pokemonId: 2, slot: null } })).status).toBe(400);
    });

    it("swaps keeping the slot and the active", async () => {
      const { c, conn, accId } = makeEnv();
      team(conn);
      fakeGame(conn);
      const r = await c.post(`/api/accounts/${accId}/team/swap`, { json: { outId: 1, inId: 3 } });
      expect(r.body).toEqual({ ok: true, confirmed: true, slot: 0 });
      expect(sent(conn)).toEqual([
        { t: "team.move", pokemonId: 1, slot: null },
        { t: "team.move", pokemonId: 3, slot: 0 },
        { t: "team.active", pokemonId: 3 },
      ]);
    });

    it("sells one depot pokemon and guards the others", async () => {
      const { c, conn, accId } = makeEnv();
      team(conn);
      fakeGame(conn);
      const post = (id: number) => c.post(`/api/accounts/${accId}/pokemon/sell`, { json: { pokemonId: id } });
      expect((await post(1)).status).toBe(400); // na equipe
      expect((await post(4)).status).toBe(400); // inicial
      expect((await post(5)).status).toBe(400); // na Coleção
      expect((await post(99)).status).toBe(404);
      expect(sent(conn)).toEqual([]);
      expect((await post(3)).body).toEqual({ ok: true, confirmed: true, pokemonId: 3 });
      expect(sent(conn)).toEqual([{ t: "shop.sellPokemon", pokemonId: 3 }]);
    });
  });

  describe("Centro Pokémon", () => {
    it("go-to-center sends centro.ir outside the Center and heals right away when already there", async () => {
      const { c, conn, accId } = makeEnv();
      expect((await c.post(`/api/accounts/${accId}/center`)).body).toEqual({ ok: true });
      expect(sent(conn).map((m) => m.t)).toEqual(["centro.ir"]);
      conn.hunt._ws.sent.length = 0;
      conn.estado.noCentro = true;
      expect((await c.post(`/api/accounts/${accId}/center`)).body).toEqual({ ok: true, method: "heal" });
      expect(sent(conn)).toEqual([{ t: "centro.curar" }]);
    });

    it("bulk center heals accounts already at the Center", async () => {
      const { c, conn } = makeEnv();
      conn.estado.noCentro = true;
      const r = await c.post("/api/bulk/center");
      expect(r.body.sent).toEqual(["Ash"]);
      expect(sent(conn)).toEqual([{ t: "centro.curar" }]);
    });

    it("arriving at the Center asks Nurse Joy to heal once per visit", async () => {
      const { conn } = makeEnv();
      await conn._healOnCenterArrival();
      expect(sent(conn)).toEqual([]); // na hunt: nada
      conn.hunt.handleFrame({ t: "batalha", ev: [{ k: "centro", motivo: "morte" }] });
      await conn._healOnCenterArrival();
      await conn._healOnCenterArrival();
      expect(sent(conn)).toEqual([{ t: "centro.curar" }]);
      conn.hunt.handleFrame({ t: "batalha", ev: [{ k: "curado" }] });
      expect(conn.hunt.liveEvents[0].kind).toBe("healed");
      // Dentro da casa não há Enfermeira; ao voltar à praça, pede de novo.
      conn.estado.casa = { dentro: true };
      await conn._healOnCenterArrival();
      conn.estado.casa = { dentro: false };
      await conn._healOnCenterArrival();
      expect(sent(conn)).toEqual([{ t: "centro.curar" }, { t: "centro.curar" }]);
      // Sai para a hunt e volta: nova visita, nova cura.
      conn.hunt.handleFrame({ t: "batalha", ev: [{ k: "hunt", slug: "shellder", nome: "Shellder" }] });
      await conn._healOnCenterArrival();
      conn.hunt.handleFrame({ t: "campo.init", mapa: "centro" });
      await conn._healOnCenterArrival();
      expect(sent(conn).filter((m) => m.t === "centro.curar")).toHaveLength(3);
    });
  });
});
