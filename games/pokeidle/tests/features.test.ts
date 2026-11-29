/**
 * Testes de FeaturesManager e funções puras de features.ts.
 */
import { describe, expect, it } from "vitest";
import type { Dict } from "@tavern/core";
import { buildAccountConfig } from "../src/config.ts";
import {
  bankFee,
  cartelaValida,
  cartelasLiberadas,
  destroyBlockReason,
  diaDoPrey,
  FeatureError,
  FeaturesManager,
  preyDoMomento,
  type FeaturesConnection,
} from "../src/features.ts";
import { HuntSession } from "../src/hunt.ts";

const NOW_MS = 1_795_000_000_000; // 2026-11-18 ~12:26 UTC (antes das 18:00 de Brasília)
const TOKEN = "tok_" + "z".repeat(30);

function batalha(...evs: Dict[]): Dict {
  return { t: "batalha", ev: evs };
}

interface MockEnv {
  conn: FeaturesConnection;
  fm: FeaturesManager;
  sent: Dict[];
  notes: Array<[string, string, number | undefined, Array<[string, string, boolean]> | null | undefined]>;
  setResponder(fn: ((frame: Dict) => Dict[]) | null): void;
}

function makeEnv(opts?: {
  gold?: number;
  level?: number;
  nick?: string;
  id?: number;
  autoPrey?: boolean;
  isAutomationPaused?: () => boolean;
}): MockEnv {
  const sent: Dict[] = [];
  const notes: MockEnv["notes"] = [];
  let responder: ((frame: Dict) => Dict[]) | null = null;
  let fm!: FeaturesManager;

  const acc = buildAccountConfig({
    id: opts?.id ?? 1,
    nick: opts?.nick ?? "Ash",
    token: TOKEN,
    device_id: "dev-12345678",
    options: { auto_prey: opts?.autoPrey ?? false },
  });

  const conn: FeaturesConnection = {
    acc,
    estado: {
      level: opts?.level ?? 50,
      gold: opts?.gold ?? 500_000,
      huntSlug: "shellder",
      servidorAgora: NOW_MS,
      items: { "200": 9, "70001": 3 },
      activeId: 1,
      automation: { autoPotion: true, pokemonTravado: [3] },
      pokemons: [
        { id: 1, nome: "Charizard", speciesId: 6, slot: 0, level: 100 },
        { id: 2, nome: "Rattata", speciesId: 19, slot: null, level: 20, nota: 3.6 },
        { id: 3, nome: "Pidgey", speciesId: 16, slot: null, level: 20 },
        { id: 4, nome: "Gyarados", speciesId: 130, slot: null, level: 80, shiny: true },
        { id: 5, nome: "Zubat", speciesId: 41, slot: null, level: 15 },
        { id: 6, nome: "Mewtwo", speciesId: 150, slot: null, level: 70 },
      ],
    },
    hunts: [
      { slug: "shellder", nome: "Shellder", area: "kanto", nivel: 30, especies: [{ pokeId: 90, nome: "Shellder" }] },
      { slug: "onix", nome: "Onix", area: "kanto", nivel: 40, especies: [{ pokeId: 95, nome: "Onix" }] },
      { slug: "dragonite", nome: "Dragonite", area: "kanto", nivel: 900, especies: [{ pokeId: 149, nome: "Dragonite" }] },
    ],
    hunt: { session: new HuntSession("shellder") },
    mercadoCfg: {},
    bossesJogaveis: [],
    notifier: {
      send(title, desc = "", color, fields) {
        notes.push([title, desc, color, fields]);
      },
    },
    canSend: true,
    async sendFrame(frame: Dict) {
      sent.push(frame);
      if (responder) {
        const replies = responder(frame) || [];
        queueMicrotask(() => {
          for (const reply of replies) {
            fm.handleFrame(reply);
          }
        });
      }
    },
    serverNowMs: () => NOW_MS,
  };

  fm = new FeaturesManager(conn, { isAutomationPaused: opts?.isAutomationPaused });
  fm.bankCooldownS = 0;

  return {
    conn,
    fm,
    sent,
    notes,
    setResponder: (fn) => {
      responder = fn;
    },
  };
}

// ---------------------------------------------------------------- 1) Auto-venda do Depot
describe("FeaturesManager — Auto-venda do Depot", () => {
  it("sends frame and reflects state on toggle and event", async () => {
    const { conn, fm, sent } = makeEnv();
    const res = await fm.setAutoVendaDepot(true);
    expect(res).toBe(true);
    expect(sent).toEqual([{ t: "shop.autoVendaDepot", ativo: true }]);
    expect(conn.estado.automation.autoVendaDepot).toBe(true);

    fm.handleFrame(batalha({ k: "autoVendaDepot", ativo: false }));
    expect(conn.estado.automation.autoVendaDepot).toBe(false);
    expect(fm.view().autoVendaDepot).toBe(false);
  });
});

// ---------------------------------------------------------------- 2) Avisos
describe("FeaturesManager — Avisos", () => {
  it("notifies market, egg, and boss events and records feed", () => {
    const { fm, notes } = makeEnv();
    fm.handleFrame(
      batalha(
        { k: "marketVendido", descricao: "10× Fire Stone", valor: 5000, moeda: "gold" },
        { k: "marketExpirou", descricao: "Rattata Nv 20" },
        { k: "ovoChocou", pokemon: { nome: "Togepi", shiny: true } },
        { k: "bossMorto", nome: "Entei", key: "entei", drops: [{ nome: "Boss Token", qtd: 2 }] },
        { k: "hunt", slug: "x" }, // evento sem aviso
      ),
    );
    expect(notes).toHaveLength(4);
    expect(notes[0]![1]).toContain("5,000 coins");
    expect(notes[0]![1]).toContain("Fire Stone");
    expect(notes[1]![1]).toContain("vencido");
    expect(notes[2]![1]).toContain("Togepi");
    expect(notes[2]![1]).toContain("shiny");
    expect(notes[3]![1]).toContain("Entei");
    expect(notes[3]![3]).toEqual([["Drops", "Boss Token×2", false]]);
    expect(fm.feed.map((e) => e.kind)).toEqual(["bossMorto", "ovoChocou", "marketExpirou", "marketVendido"]);
  });
});

// ---------------------------------------------------------------- 3) Banco
describe("FeaturesManager — Banco", () => {
  function bankResponder(opts?: { destLevel?: number; refuse?: string }) {
    const destLevel = opts?.destLevel ?? 50;
    return (f: Dict): Dict[] => {
      if (f.t === "banco.consultar") {
        if (opts?.refuse) {
          return [batalha({ k: "bancoDestino", pedido: f.nick, erro: opts.refuse })];
        }
        return [batalha({ k: "bancoDestino", pedido: f.nick, nick: f.nick, level: destLevel })];
      }
      if (f.t === "banco.coins") {
        return [
          batalha({
            k: "amigoCoinsEnviou",
            nick: f.nick,
            valor: f.valor,
            liquido: f.valor - bankFee(f.valor),
          }),
        ];
      }
      return [];
    };
  }

  it("bankPlan respects reserve, min, target, and offline", () => {
    const e1 = makeEnv({ gold: 500_000, nick: "Ash", id: 1 });
    const e2 = makeEnv({ gold: 12_000, nick: "Misty", id: 2 });

    const p1 = e1.fm.bankPlan("Brock", 11_500);
    expect(p1.status).toBe("ok");
    expect(p1.amount).toBe(488_500);
    expect(p1.fee).toBe(73_275);
    expect(p1.net).toBe(415_225);

    const p2 = e2.fm.bankPlan("Brock", 11_500);
    expect(p2.status).toBe("skip");
    expect(p2.detail).toContain("mínimo");

    const selfPlan = e1.fm.bankPlan("ash", 11_500);
    expect(selfPlan.status).toBe("skip");
    expect(selfPlan.detail).toContain("destino");
    expect(e1.sent).toEqual([]);
  });

  it("bankSend consults destination then sends coins", async () => {
    const e1 = makeEnv({ gold: 500_000 });
    e1.setResponder(bankResponder());
    const res = await e1.fm.bankSend("Brock", 498_000);
    expect(e1.sent).toEqual([
      { t: "banco.consultar", nick: "Brock" },
      { t: "banco.coins", nick: "Brock", valor: 498_000 },
    ]);
    expect(res.ok).toBe(true);
    expect(res.status).toBe("enviado");
    expect(res.fee).toBe(74_700);
    expect(res.net).toBe(498_000 - 74_700);
  });

  it("bankSend stops when destination is refused or low level", async () => {
    const e1 = makeEnv();
    e1.setResponder(bankResponder({ refuse: "banco.nickNaoEncontrado" }));
    const r1 = await e1.fm.bankSend("Ninguem", 5000);
    expect(e1.sent).toEqual([{ t: "banco.consultar", nick: "Ninguem" }]);
    expect(r1.status).toBe("recusado");
    expect(r1.detail).toContain("nickNaoEncontrado");

    const e2 = makeEnv();
    e2.setResponder(bankResponder({ destLevel: 5 }));
    const r2 = await e2.fm.bankSend("Novato", 5000);
    expect(e2.sent.map((f) => f.t)).toEqual(["banco.consultar"]);
    expect(r2.status).toBe("recusado");
  });

  it("bankSend rejects invalid nick or self-transfer", async () => {
    const { fm } = makeEnv();
    await expect(fm.bankSend("a b", 5000)).rejects.toThrow(FeatureError);
    await expect(fm.bankSend("ash", 5000)).rejects.toThrow(FeatureError);
    await expect(fm.bankSend("Brock", 500)).rejects.toThrow(FeatureError);
  });
});

// ---------------------------------------------------------------- 4) Mercado
describe("FeaturesManager — Mercado", () => {
  it("creates item listing and checks free stock & min price", async () => {
    const { fm, sent, setResponder } = makeEnv();
    await expect(
      fm.marketCreate({ tipo: "item", itemId: 70001, qtd: 4, preco: 900, moeda: "gold" }),
    ).rejects.toThrow(/3 livre/);
    await expect(
      fm.marketCreate({ tipo: "item", itemId: 70001, qtd: 2, preco: 1, moeda: "gold" }),
    ).rejects.toThrow(FeatureError);

    setResponder((f) =>
      f.t === "market.criar" ? [batalha({ k: "marketCriado", descricao: "2× Item" })] : [],
    );
    const r = await fm.marketCreate({ tipo: "item", itemId: 70001, qtd: 2, preco: 900, moeda: "gold" });
    expect(r.ok).toBe(true);
    expect(r.confirmed).toBe(true);
    expect(sent).toEqual([
      {
        t: "market.criar",
        tipo: "item",
        itemId: 70001,
        pokemonId: null,
        casaId: null,
        bicicletaId: null,
        qtd: 2,
        preco: 900,
        moeda: "gold",
        dias: null,
      },
    ]);
  });

  it("creates pokemon listing checking team, collection, and days", async () => {
    const { fm, sent, setResponder } = makeEnv();
    const base = { tipo: "pokemon", qtd: 1, preco: 50_000, moeda: "gold", dias: 3 };
    await expect(fm.marketCreate({ ...base, pokemonId: 1 })).rejects.toThrow(FeatureError); // ativo
    await expect(fm.marketCreate({ ...base, pokemonId: 3 })).rejects.toThrow(FeatureError); // coleção
    await expect(fm.marketCreate({ ...base, pokemonId: 2, dias: 99 })).rejects.toThrow(FeatureError);

    setResponder((f) =>
      f.t === "market.criar" ? [batalha({ k: "marketCriado", descricao: "Rattata" })] : [],
    );
    const r = await fm.marketCreate({ ...base, pokemonId: 2 });
    expect(r.confirmed).toBe(true);
    expect(sent.at(-1)).toMatchObject({ pokemonId: 2, dias: 3, qtd: 1 });
  });

  it("cancels and edits listing", async () => {
    const { fm, sent, setResponder } = makeEnv();
    setResponder((f) => {
      if (f.t === "market.cancelar") return [batalha({ k: "marketCancelado" })];
      if (f.t === "market.estender") return [batalha({ k: "marketEstendido", id: f.id, expiraEm: 123 })];
      return [];
    });
    const r1 = await fm.marketCancel(77);
    expect(r1.confirmed).toBe(true);
    expect(sent.at(-1)).toEqual({ t: "market.cancelar", id: 77 });

    const r2 = await fm.marketEdit(78, { preco: 999, moeda: "orb", dias: 2 });
    expect(r2.ok).toBe(true);
    expect(r2.extended.confirmed).toBe(true);
    expect(sent.slice(-2)).toEqual([
      { t: "market.estender", id: 78, dias: 2 },
      { t: "market.editar", id: 78, preco: 999, moeda: "orb" },
    ]);
  });
});

// ---------------------------------------------------------------- 5) Prey
describe("FeaturesManager — Prey", () => {
  it("prey day flips at 18h Brasilia (21:00 UTC)", () => {
    const ms = (h: number, m: number) => Date.UTC(2026, 10, 18, h, m, 0);
    expect(diaDoPrey(ms(20, 59))).toBe("2026-11-18");
    expect(diaDoPrey(ms(21, 0))).toBe("2026-11-19");
  });

  it("cartelaValida / preyDoMomento / cartelasLiberadas", () => {
    expect(cartelaValida(null)).toBeNull();
    expect(cartelasLiberadas({})).toBe(1);
    expect(cartelasLiberadas({ preyCartela2: 1 })).toBe(2);
    const p = preyDoMomento({ prey: { dia: "2026-01-01", cartelas: [{ lista: [90], bonus: "dano", est: 2 }] } }, "2026-01-02");
    expect(p.cartelas).toEqual([null, null]);
  });

  it("auto prey rolls free and picks current hunt species", async () => {
    const { fm, sent, setResponder } = makeEnv({ autoPrey: true });
    const dia = diaDoPrey(NOW_MS);
    setResponder((f) =>
      f.t === "prey.roletar"
        ? [
            batalha({
              k: "preyRoletou",
              cartela: 0,
              categoria: "tudo",
              c: { lista: [149, 95, 90], bonus: "captura", est: 4, n: [0, 0, 0] },
            }),
          ]
        : [],
    );

    await fm.checkAutoPrey();
    await Promise.resolve();
    fm._lastPreyTick = 0;
    await fm.checkAutoPrey();

    expect(sent).toEqual([
      { t: "prey.roletar", cartela: 0, categoria: "tudo", dia, n: 0 },
      { t: "prey.escolher", cartela: 0, dia, pk: 90 }, // Shellder = hunt atual
    ]);
    expect(sent.some((f) => ["pokemon", "bonus", "estrelas"].includes(f.categoria))).toBe(false);
  });

  it("auto prey respects automation pause gate, off by default, and skips unknown species", async () => {
    let paused = true;
    const { conn, fm, sent } = makeEnv({ autoPrey: true, isAutomationPaused: () => paused });
    await fm.checkAutoPrey();
    expect(sent).toEqual([]); // pausado

    paused = false;
    conn.acc = { ...conn.acc, autoPrey: false };
    await fm.checkAutoPrey();
    expect(sent).toEqual([]); // desligado

    const dia = diaDoPrey(NOW_MS);
    conn.acc = { ...conn.acc, autoPrey: true };
    conn.estado.automation.prey = {
      dia,
      cartelas: [{ lista: [149], bonus: "dano", est: 1, n: [0, 0, 0] }],
    };
    await fm.checkAutoPrey();
    expect(sent).toEqual([]); // Dragonite acima do nível -> escolha manual
    expect(fm.feed[0]!.text).toContain("escolha manual");
  });

  it("manual prey roll & choose work even while automation is paused", async () => {
    const { fm, sent, setResponder } = makeEnv({ isAutomationPaused: () => true });
    const dia = diaDoPrey(NOW_MS);
    await expect(fm.preyRollFree(1)).rejects.toThrow(/bloqueada/);

    setResponder((f) =>
      f.t === "prey.roletar"
        ? [
            batalha({
              k: "preyRoletou",
              cartela: 0,
              categoria: "tudo",
              c: { lista: [95, 90], bonus: "dano", est: 2, n: [0, 0, 0] },
            }),
          ]
        : [
            batalha({
              k: "preyEscolheu",
              cartela: 0,
              c: { lista: [95, 90], pk: f.pk, bonus: "dano", est: 2, n: [0, 0, 0] },
            }),
          ],
    );

    const r1 = await fm.preyRollFree(0);
    expect(r1.confirmed).toBe(true);
    await expect(fm.preyRollFree(0)).rejects.toThrow(/já foi usada/);
    await expect(fm.preyChoose(0, 149)).rejects.toThrow(/não está na lista/);

    const r2 = await fm.preyChoose(0, 95);
    expect(r2.confirmed).toBe(true);
    expect(sent.at(-1)).toEqual({ t: "prey.escolher", cartela: 0, dia, pk: 95 });
    const view = fm.preyView();
    expect(view.cartelas[0].pk).toBe(95);
    expect(view.cartelas[0].pkNome).toBe("Onix");
  });
});

// ---------------------------------------------------------------- 6) Boss
describe("FeaturesManager — Boss", () => {
  it("toggles boss auto, checks entries, and enters boss", async () => {
    const { conn, fm, sent } = makeEnv();
    conn.bossesJogaveis = [
      {
        key: "entei",
        name: "Entei",
        level: 100,
        minNivelTreinador: 40,
        entrada: { itemId: 70001, qtd: 1, nome: "Boss Token" },
      },
    ];

    await expect(fm.bossAuto(true, "raikou")).rejects.toThrow(FeatureError);
    const r = await fm.bossAuto(true, "entei");
    expect(r).toEqual({ ok: true, auto: true, key: "entei" });
    expect(sent).toEqual([{ t: "boss.auto", ativo: true, key: "entei" }]);
    expect(fm.view().boss.bosses[0].entries).toBe(3);
    expect(fm.view().boss.bosses[0].levelOk).toBe(true);

    fm.handleFrame(batalha({ k: "bossAuto", ativo: false }));
    expect(conn.estado.boss.auto).toBe(false);

    expect(await fm.bossEnter("entei")).toEqual({ ok: true });
    expect(sent.at(-1)).toEqual({ t: "boss.entrar", key: "entei" });
  });
});

// ---------------------------------------------------------------- 7) Oferenda / Sacrifício
describe("FeaturesManager — Oferenda / Sacrifício", () => {
  function protResponder(prot: number[], okKind: string) {
    return (f: Dict): Dict[] => {
      if (f.t === "oferenda.protegidos") return [{ t: "oferenda", protegidos: prot }];
      if (f.t === "oferenda.girar" || f.t === "sacrificio.sacrificar") {
        return [batalha({ k: okKind, pokemonIds: f.pokemonIds })];
      }
      return [];
    };
  }

  it("blocks shiny, collection, team/active, legendary, and protected pokemon", async () => {
    const { fm, sent, setResponder } = makeEnv();
    setResponder(protResponder([5], "oferenda"));

    const r1 = await fm.destroy("oferenda", [1, 2, 3, 4, 5]);
    expect(r1.ok).toBe(false);
    const reasons = Object.fromEntries(r1.blocked.map((b: Dict) => [b.id, b.reason]));
    expect(reasons).toEqual({
      1: "ativo",
      3: "coleção/travado",
      4: "shiny",
      5: "protegido pelo jogo",
    });
    expect(sent.map((f) => f.t)).toEqual(["oferenda.protegidos"]);

    const r2 = await fm.destroy("sacrificio", [6]);
    expect(r2.ok).toBe(false);
    expect(r2.blocked[0].reason).toBe("lendário/mítico");
  });

  it("sends only allowed ids and enforces oferenda limit of 5", async () => {
    const { conn, fm, sent, setResponder } = makeEnv();
    setResponder(protResponder([], "oferenda"));
    const r1 = await fm.destroy("oferenda", [2]);
    expect(r1.confirmed).toBe(true);
    expect(r1.sent).toEqual([2]);
    expect(sent.at(-1)).toEqual({ t: "oferenda.girar", pokemonIds: [2] });

    setResponder(protResponder([], "sacrificio"));
    const r2 = await fm.destroy("sacrificio", [2]);
    expect(r2.confirmed).toBe(true);
    expect(sent.at(-1)).toEqual({ t: "sacrificio.sacrificar", pokemonIds: [2] });

    const allowed = conn.estado.pokemons
      .filter((p: Dict) => destroyBlockReason(p, conn.estado, new Set()) === null)
      .map((p: Dict) => p.id);
    expect(allowed).toEqual([2, 5]);

    await expect(fm.destroy("oferenda", [2, 5, 7, 8, 9, 10])).rejects.toThrow(/5/);
  });
});
