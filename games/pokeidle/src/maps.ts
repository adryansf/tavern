/**
 * Mapa do jogo para o painel: região de cada hunt e os níveis (tiers) de Outland.
 *
 * Os tiers vêm do `welcome.outlandTiers` do jogo (com esta tabela como reserva, copiada do cliente oficial). O jogo
 * usa o tier escolhido pela conta (`estado.outlandTier`) só se o nível do treinador alcança; senão cai para o maior
 * tier liberado. O cliente troca o tier com `{"t": "outland.tier", "tier": N}`.
 */
import { isDict, isInt, pyInt, pyMod, type Dict } from "@tavern/core";

export interface OutlandTier {
  tier: number;
  rotulo: string;
  nivel: number;
  mult: number;
}

export const DEFAULT_TIER = 1;
export const DEFAULT_TIERS: OutlandTier[] = [
  { tier: 1, rotulo: "Outland 1", nivel: 150, mult: 1 },
  { tier: 2, rotulo: "Outland 2", nivel: 1000, mult: 1.25 },
  { tier: 3, rotulo: "Outland 3", nivel: 2000, mult: 1.5 },
  { tier: 4, rotulo: "Outland 4", nivel: 4000, mult: 2 },
  { tier: 5, rotulo: "Outland 5", nivel: 8000, mult: 3 },
  { tier: 6, rotulo: "Outland 6", nivel: 16000, mult: 4 },
  { tier: 7, rotulo: "Outland 7", nivel: 24000, mult: 6 },
  { tier: 8, rotulo: "Outland 8", nivel: 36000, mult: 8 },
];

export function normalizeTiers(raw: unknown): OutlandTier[] {
  const tiers = [];
  for (const t of Array.isArray(raw) ? raw : []) {
    if (!isDict(t) || !isInt(t.tier)) continue;
    tiers.push({ tier: t.tier, rotulo: String(t.rotulo || `Outland ${t.tier}`),
      nivel: pyInt(t.nivel || 0), mult: t.mult || 1 });
  }
  return tiers.length ? tiers.sort((a, b) => a.tier - b.tier) : DEFAULT_TIERS.map(t => ({ ...t }));
}

export function effectiveTier(tiers: OutlandTier[], chosen: unknown, level: unknown): OutlandTier {
  let tier: number;
  let trainerLevel: number;
  try {
    tier = pyInt(chosen || DEFAULT_TIER);
    trainerLevel = pyInt(level || 0);
  } catch {
    tier = DEFAULT_TIER;
    trainerLevel = 0;
  }
  const pick = tiers.find(t => t.tier === tier) ?? tiers[0];
  return trainerLevel >= pick.nivel ? pick : tiers.findLast(t => trainerLevel >= t.nivel) ?? tiers[0];
}

export const REGION_LABELS: Record<string, string> = {
  kanto: "Kanto", outland: "Outland", johto: "Johto", hoenn: "Hoenn", sinnoh: "Sinnoh",
  unova: "Unova", kalos: "Kalos", alola: "Alola", galar: "Galar", paldea: "Paldea", orre: "Orre",
};

export const _GENERATIONS: [number, number, string][] = [
  [1, 151, "kanto"], [152, 251, "johto"], [252, 386, "hoenn"], [387, 493, "sinnoh"],
  [494, 649, "unova"], [650, 721, "kalos"], [722, 809, "alola"], [810, 905, "galar"], [906, 1025, "paldea"],
];

export function _dex(pokeId: number): number | null {
  if (pokeId <= 1025) return pokeId;
  if (13000 <= pokeId && pokeId < 14000) return pokeId - 13000; // clones de Orre
  if (2000 <= pokeId && pokeId < 13000) return null; // Outland, megas e formas ficam de fora
  return pyMod(pokeId, 1000);
}

export function _generation(hunt: Dict): string | null {
  const weight = new Map<string, number>();
  for (const e of hunt.especies || []) {
    const dex = isDict(e) ? _dex(pyInt(e.pokeId || 0)) : null;
    const gen = _GENERATIONS.find(([a, b]) => dex !== null && a <= dex && dex <= b)?.[2];
    if (gen) weight.set(gen, (weight.get(gen) ?? 0) + (e.pontos || 1));
  }
  return [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function regionOfHunt(hunt: unknown): string | null {
  if (!isDict(hunt)) return null;
  const reg = String(hunt.regiao || "").toLowerCase();
  if (reg) return reg.startsWith("outland") ? "outland" : reg;
  const area = String(hunt.area || "").toLowerCase();
  if (area === "outland") return area;
  return _generation(hunt) || area || null;
}
