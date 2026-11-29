import { now, pyRound, Router } from "@tavern/core";
import { expect, test } from "vitest";
import { _catalog } from "../src/api/actions-api.ts";
import { registerPokemonSheetRoutes } from "../src/api/pokemon-sheet-api.ts";
import type { AccountManager } from "../src/manager.ts";
import * as pw from "../src/pvp-power.ts";
import * as pcalc from "../src/pokemon-calc.ts";

const TYRANITAR = {
  "pokeId": 248,
  "name": "Tyranitar",
  "baseHp": 100,
  "baseAtk": 134,
  "baseDef": 110,
  "baseSpAtk": 95,
  "baseSpDef": 100,
  "baseSpeed": 61,
  "type1": "ROCK",
  "type2": "DARK",
  "attacks": [
    {
      "name": "Rock Throw",
      "power": 96,
      "type": "ROCK",
      "category": "PHYSICAL",
      "cooldownMs": 29100,
      "learnLevel": 1
    },
    {
      "name": "Crumbling Rain",
      "power": 600,
      "type": "ROCK",
      "category": "PHYSICAL",
      "cooldownMs": 60000,
      "learnLevel": 1
    }
  ]
};
const TYR_PK = {
  "id": 3289961,
  "speciesId": 248,
  "level": 2064,
  "quality": 1.711,
  "potencia": 1,
  "shiny": false,
  "refino": {
    "atk": 1
  },
  "ivs": {
    "hp": 17,
    "atk": 23,
    "def": 20,
    "spAtk": 28,
    "spDef": 32,
    "speed": 32
  },
  "stats": {
    "hp": 4607,
    "atk": 5741,
    "def": 4758,
    "spAtk": 4789,
    "spDef": 5202,
    "speed": 4297
  }
};
const TURT_PK = {
  "id": 1,
  "speciesId": 387,
  "nome": "Turtwig",
  "level": 20,
  "quality": 1.377,
  "potencia": 1,
  "shiny": true,
  "ivs": {
    "hp": 31,
    "atk": 31,
    "def": 24,
    "spAtk": 11,
    "spDef": 32,
    "speed": 24
  },
  "refino": {},
  "stats": {
    "hp": 95,
    "atk": 100,
    "def": 80,
    "spAtk": 40,
    "spDef": 90,
    "speed": 50
  }
};

test("matches the game's PvP power for Tyranitar", () => {
  expect([2064, 100, 150].map(pw.arenaLevel)).toEqual([488, 100, 150]);
  expect(pw.pvpPower(TYR_PK, TYRANITAR)).toBe(82354);
});

test("species range follows the special attack gap", () => {
  expect(pw.speciesRange(TYRANITAR)).toBe(1);
  expect([60, 90, 120].map(baseSpAtk => pw.speciesRange({ baseHp: 50, baseAtk: 50, baseSpAtk })))
    .toEqual([2, 3, 4]);
});

test("keeps valid picks and fills houses by range", () => {
  expect(pw.HOUSES).toHaveLength(30);
  const out = pw.fillHouses([null, null, null], [1, 4, 1]);
  expect(out).toEqual([2, 23, 3]);
  expect(new Set(out).size).toBe(3);
  const invalid = pw.fillHouses([5, 5, 99], [1, 1, 1]);
  expect(invalid[0]).toBe(5);
  expect(new Set(invalid).size).toBe(3);
});

function species(pokeId: number, name: string, stats: number[], evolvesToId: number | null = null, evolveLevel = 0) {
  const [baseHp, baseAtk, baseDef, baseSpAtk, baseSpDef, baseSpeed] = stats;
  return { pokeId, name, baseHp, baseAtk, baseDef, baseSpAtk, baseSpDef, baseSpeed, evolvesToId, evolveLevel,
    looktype: 60000 + pokeId, type1: "GRASS", type2: null, attacks: [] };
}

const TURTWIG = species(387, "Turtwig", [55, 68, 64, 45, 55, 31], 388, 18);
const GROTLE = species(388, "Grotle", [75, 89, 85, 55, 65, 36], 389, 32);
const TORTERRA = species(389, "Torterra", [95, 109, 105, 75, 85, 56]);
const CHAIN = Object.fromEntries([TURTWIG, GROTLE, TORTERRA].map(s => [s.pokeId, s]));

test("matches the game's shiny Turtwig example", () => {
  const c = pcalc.calculadora(TURT_PK, TURTWIG, CHAIN)!;
  expect(c).toMatchObject({ nota: 6.338, faixa: "poderoso", mercado: true });
  expect(c.proxima.faixa).toBe("mitico");
  expect(pyRound(c.proxima.falta, 3)).toBe(0.663);
  expect(c.finais).toHaveLength(1);
  expect(c.finais[0]).toMatchObject({ name: "Torterra", nota: 6.747 });
  expect(["iv", "qualidade", "potencia", "shiny"].map(k => pyRound(c.eixos[k], 2))).toEqual([0.29, 0.21, 0, 0.5]);
  expect(c.stats[0].key).toBe("atk");
  expect(pyRound(c.stats[0].pct, 2)).toBe(0.21);
  expect(c.combate).toMatchObject({ mult: 3, poderRanking: 118 });
});

test("returns no evolutions for a final species and omits the note for legendaries", () => {
  expect(pcalc.calculadora({ ...TURT_PK, speciesId: 389 }, TORTERRA, CHAIN)?.finais).toEqual([]);
  const leg = species(150, "Mewtwo", [106, 110, 90, 154, 90, 130]);
  const c = pcalc.calculadora({ ...TURT_PK, speciesId: 150 }, leg, { 150: leg })!;
  expect(c).toMatchObject({ lendario: true, combate: { lendario: 4 } });
  expect(c).not.toHaveProperty("nota");
});

test("the pre-evolution sets a floor on the note", () => {
  const c = pcalc.calculadora({ ...TURT_PK, shiny: false }, GROTLE, CHAIN)!;
  const bases = pcalc.basesDaEspecie(GROTLE);
  const solo = pcalc.notaPokemon({ iv: 153, ivs: TURT_PK.ivs, qualidade: 1.377, potencia: 1, shiny: false,
    bases, basesLimites: bases });
  expect(c.nota).toBeGreaterThanOrEqual(solo.nota);
});

test("the Pokémon sheet carries the calculator when the species is known", async () => {
  const full = new Map([TURTWIG, GROTLE, TORTERRA].map(s => [s.pokeId, s]));
  const saved = { ..._catalog };
  _catalog.full = full;
  _catalog.exp = now() + 60;
  try {
    const router = new Router();
    registerPokemonSheetRoutes(router, { connections: () => [] } as unknown as AccountManager);
    const sheet = (pokemon: object) => router.handle({ method: "POST", path: "/api/pokemon/sheet", body: { pokemon } });
    expect((await sheet(TURT_PK)).body).toMatchObject({ calc: { nota: 6.338, finais: [{ name: "Torterra" }] } });
    expect((await sheet({ ...TURT_PK, ivs: {}, speciesId: 999 })).body).toMatchObject({ calc: null });
  } finally {
    delete _catalog.full;
    delete _catalog.exp;
    Object.assign(_catalog, saved);
  }
});
