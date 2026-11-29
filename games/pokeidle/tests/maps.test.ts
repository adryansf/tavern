import { expect, test } from "vitest";
import { DEFAULT_TIERS, effectiveTier, normalizeTiers, regionOfHunt } from "../src/maps.ts";

test("uses the selected tier when the trainer level allows", () => {
  const tiers = normalizeTiers(null);
  expect(effectiveTier(tiers, 2, 1000).tier).toBe(2);
  expect(effectiveTier(tiers, 3, 1500).tier).toBe(2);
  expect(effectiveTier(tiers, 8, 36000).tier).toBe(8);
  expect(effectiveTier(tiers, null, 10).tier).toBe(1);
  expect(effectiveTier(tiers, "x", "y").tier).toBe(1);
});

test("normalizes welcome tiers and falls back to defaults", () => {
  expect(normalizeTiers([])).toEqual(DEFAULT_TIERS);
  const tiers = normalizeTiers([{ tier: 2, nivel: 5, mult: 2 }, { tier: 1, rotulo: "O1", nivel: 1 }, "lixo", {}]);
  expect(tiers.map(t => t.tier)).toEqual([1, 2]);
  expect(tiers[1].rotulo).toBe("Outland 2");
});

test("resolves the region from the hunt catalogue", () => {
  expect(regionOfHunt({ regiao: "hoenn" })).toBe("hoenn");
  expect(regionOfHunt({ regiao: "outland2" })).toBe("outland");
  expect(regionOfHunt({ area: "outland" })).toBe("outland");
  expect(regionOfHunt({ area: "kanto", especies: [{ pokeId: 160, pontos: 3 }, { pokeId: 1, pontos: 1 }] })).toBe("johto");
  expect(regionOfHunt({ area: "orre", especies: [{ pokeId: 13261, pontos: 2 }] })).toBe("hoenn");
  expect(regionOfHunt({ area: "kanto" })).toBe("kanto");
  expect(regionOfHunt(null)).toBeNull();
});
