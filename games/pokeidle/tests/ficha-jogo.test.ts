import { expect, test } from "vitest";
import { dexExibicao, fichaDoJogo, normalizarApelido } from "../src/ficha-jogo.ts";
import * as pcalc from "../src/pokemon-calc.ts";

// As regras abaixo são as do cliente do jogo (pokeidle.io 1.539.5). O Tavern foi conferido contra ele em 14.280 fichas
// aleatórias (todas as espécies, três idiomas): o texto saiu idêntico.

const esp = (pokeId: number, name: string, extra: Record<string, unknown> = {}) => ({
  pokeId, name, type1: "NORMAL", type2: null,
  baseHp: 50, baseAtk: 50, baseDef: 50, baseSpAtk: 50, baseSpDef: 50, baseSpeed: 50, ...extra,
});

test("formas valem pela espécie base para lendário/mítico", () => {
  expect(pcalc.ehLendarioOuMitico(8386)).toBe(true); // Deoxys Attack
  expect(pcalc.ehLendarioOuMitico(5144)).toBe(true); // Galarian Articuno
  expect(pcalc.ehLendarioOuMitico(9017)).toBe(true); // Ogerpon Wellspring
  expect(pcalc.ehLendarioOuMitico(5052)).toBe(false); // Galarian Meowth
});

test("piso da nota enxerga as evoluções entre gerações, sem Outland nem cópias fantasma", () => {
  const species = new Map<number, Record<string, unknown>>([
    [220, esp(220, "Swinub", { evolvesToId: 221, evolveLevel: 33 })],
    [221, esp(221, "Piloswine")], // no catálogo cru vem sem evolução; o jogo liga a Mamoswine
    [473, esp(473, "Mamoswine", { baseAtk: 130 })],
    [13220, esp(13220, "Swinub", { evolvesToId: 221 })], // Hoenn com o número antigo: o jogo tira do catálogo
    [2001, esp(2001, "Outland", { evolvesToId: 473 })], // Outland: o jogo zera a evolução
  ]);
  const anc = pcalc.ancestraisDe(species.get(473)!, species);
  expect(anc.map((a) => a.passos)).toEqual([1, 2]);
  expect(anc).toHaveLength(2);
});

test("ficha do jogo: nome exibido, Pokédex, poder de referência, refino e HP", () => {
  const tyranitar = esp(248, "Tyranitar", {
    type1: "ROCK", type2: "DARK", baseHp: 100, baseAtk: 134, baseDef: 110, baseSpAtk: 95, baseSpDef: 100, baseSpeed: 61,
  });
  const species = new Map([[248, tyranitar]]);
  const pk = {
    speciesId: 248, nome: "Tyranitar", apelido: "  Big   Boy ", level: 692, potencia: 3, quality: 1.599, shiny: false,
    ivs: { hp: 29, atk: 10, def: 27, spAtk: 27, spDef: 24, speed: 20 },
    refino: { hp: 3, atk: 0, def: 12, spAtk: 0, spDef: 0, speed: 9 },
  };
  const cfg = { potencias: [0, 0.05, 0.1, 0.25, 1].map((bonus, i) => ({ n: i + 1, bonus })) };
  const f = fichaDoJogo(pk, tyranitar, species, cfg)!;
  expect(f.nome).toBe("Big Boy");
  expect(f.apelido).toBe("Big Boy");
  expect(f.especie).toBe("Tyranitar");
  expect(f.dex).toBe(248);
  expect(f.lendario).toBe(false);
  // Sem o poder do próprio Pokémon: o de referência do jogo (IV 16 em tudo, P3 = ×1.1).
  expect(f.poder).toBe(
    [100, 134, 110, 95, 100, 61].reduce((s, b) => s + Math.round((b + 32) * (692 / 100) * 1.1), 0),
  );
  // SPD não é refinável no jogo.
  expect(f.refino).toEqual({ hp: 3, atk: 0, def: 12, spAtk: 0, spDef: 0 });
  // Sem maxHp o jogo não escreve a linha de HP de combate.
  expect(f.hpCombate).toBeNull();
  expect(fichaDoJogo({ ...pk, poder: 2854, maxHp: 22548 }, tyranitar, species, cfg)).toMatchObject({ poder: 2854, hpCombate: 22548 });
});

test("ficha do jogo: tipos corrigidos e número da Pokédex", () => {
  const lucario = esp(448, "Lucario", { type1: "STEEL", type2: "FIGHTING" });
  expect(fichaDoJogo({ speciesId: 448, nome: "Lucario" }, lucario, new Map([[448, lucario]]))!.tipos).toEqual(["FIGHTING", "STEEL"]);
  expect(dexExibicao(5144, null)).toBe(5144); // forma: o próprio id
  expect(dexExibicao(3006, null)).toBe(3006); // mega
  expect(dexExibicao(1025, null)).toBe(1025);
  expect(dexExibicao(2015, { pokeToDex: { 2015: 15 } })).toBe(15); // Outland: a Pokédex do welcome
  expect(dexExibicao(2015, null)).toBe(15);
  expect(normalizarApelido(42)).toBe("");
});

test("ficha do jogo: Pokémon com o número antigo de Hoenn usa a espécie nacional, pelo nome", () => {
  const nacional = esp(252, "Treecko", { type1: "GRASS" });
  const antigo = esp(13252, "Treecko", { type1: "GRASS" });
  const species = new Map([[252, nacional], [13252, antigo]]);
  expect(fichaDoJogo({ speciesId: 13252, nome: "Treecko", level: 10 }, antigo, species)!.dex).toBe(252);
});
