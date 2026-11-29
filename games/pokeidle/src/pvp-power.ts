/**
 * Poder de luta e tabuleiro do PVP, portados do cliente do jogo (`shared/ginasios.mjs`, `nota-pokemon.mjs`,
 * `pvp-tabuleiro.mjs`). O jogo calcula tudo isso no navegador; o painel precisa dos mesmos números para ordenar
 * a lista de Pokémon e mostrar o "Poder no PVP" da ficha.
 *
 * Em vez de refazer o fator de nascença (qualidade, potência, shiny, lendário), ele é deduzido dos próprios stats que
 * o servidor mandou para a conta: `stat = round((base + 2*iv) * nível/100 * fator)`. Assim vale para qualquer Pokémon.
 */
import { isDict, isInt, isNum, pyFloat, pyInt, truthy, type Dict } from "@tavern/core";

export const ARENA_FULL_LEVEL = 150;
export const ARENA_EXPO = 0.45; // ARENA_EXPO_GINASIO: o PVP usa o mesmo achatamento de nível do ginásio
export const POWER_SCALE = 1e7;
export const COMBAT_HP_MULT = 12;
export const TM_POWER = 2800;
export const TM_POWER_PVP = 1800;
export const TM_COOLDOWN_MS = 60_000;
export const BASIC_MOVE = { power: 30, cooldownMs: 2000, category: "PHYSICAL", type: null };
export const STATS = ["hp", "atk", "def", "spAtk", "spDef", "speed"] as const;
export type Stat = (typeof STATS)[number];
export const BASE_FIELD = { hp: "baseHp", atk: "baseAtk", def: "baseDef", spAtk: "baseSpAtk", spDef: "baseSpDef", speed: "baseSpeed" };
export const REFINABLE: readonly Stat[] = ["hp", "atk", "def", "spAtk", "spDef"];
export const POTENCY_BONUS = [0, 0.05, 0.1, 0.25, 1];
export const QUALITY_EXPO = { hp: 0.95, atk: 0.8, def: 0.8, spAtk: 0.8, spDef: 0.8, speed: 0.95 };

export function _round(x: number): number {
  return Math.floor(x + 0.5); // Math.round do JavaScript (meio para cima)
}

export function arenaLevel(level: unknown): number {
  const n = Math.max(1, pyInt(level || 1));
  if (n <= ARENA_FULL_LEVEL) return n;
  return Math.max(ARENA_FULL_LEVEL, _round(ARENA_FULL_LEVEL * (n / ARENA_FULL_LEVEL) ** ARENA_EXPO));
}

export function potencyMult(n: unknown): number {
  const i = n ? (_round(pyFloat(n)) || 1) - 1 : 0;
  return 1 + (POTENCY_BONUS[i] ?? 0);
}

export function bases(esp: Dict, refino: unknown): Record<string, number> {
  const r = isDict(refino) ? refino : {};
  return Object.fromEntries(STATS.map(k => {
    let value = esp[BASE_FIELD[k]] || 0;
    if (REFINABLE.includes(k)) value += Math.max(0, pyInt(r[k] || 0));
    return [k, value];
  }));
}

/** Fator de cada stat, deduzido dos stats atuais do Pokémon. */
export function birthFactors(pk: Dict, esp: Dict): Record<string, number> {
  const b = bases(esp, pk.refino);
  const ivs = pk.ivs || {};
  const stats = pk.stats || {};
  const level = Math.max(1, pyInt(pk.level || 1));
  return Object.fromEntries(STATS.map(k => {
    const raw = (b[k] + 2 * (ivs[k] || 1)) * level / 100;
    const cur = stats[k];
    const q = pyFloat(pk.quality || pk.qualidade || 1);
    const exact = q ** QUALITY_EXPO[k] * potencyMult(pk.potencia) * (truthy(pk.shiny) ? 3 : 1);
    // A fórmula direta vale quando reproduz o stat do servidor (lendário/místico tem ×4).
    return [k, isNum(cur) && raw > 0 && Math.abs(raw * exact - cur) > 1 ? cur / raw : exact];
  }));
}

export function statsAt(pk: Dict, esp: Dict, level: number, factorScale = 1): Record<string, number> {
  const b = bases(esp, pk.refino);
  const ivs = pk.ivs || {};
  const f = birthFactors(pk, esp);
  return Object.fromEntries(STATS.map(k => [k, _round((b[k] + 2 * (ivs[k] || 1)) * (level / 100) * f[k] * factorScale)]));
}

export function tmMove(tipo: string, physical: boolean, pvp: boolean): Dict {
  return { name: `Z-Move ${tipo}`, power: pvp ? TM_POWER_PVP : TM_POWER, type: tipo,
    category: physical ? "PHYSICAL" : "SPECIAL", cooldownMs: TM_COOLDOWN_MS };
}

export function _moveScore(m: Dict, level: number, st: Dict, types: string[]): number {
  const atk = m.category === "SPECIAL" ? st.spAtk : st.atk;
  const dfn = m.category === "SPECIAL" ? st.spDef : st.def;
  const stab = types.includes(m.type) ? 1.5 : 1;
  return (((2 * level) / 5 + 2) * (m.power || 0) * (atk / Math.max(1, dfn)) / 50 + 2) * stab;
}

export function bestMove(esp: Dict, level: number, st: Dict, pk: Dict, pvp: boolean): Dict {
  const moves: Dict[] = (esp.attacks || []).filter((a: Dict) => (a.learnLevel || 1) <= level);
  if (pk.tmElemental) moves.push(tmMove(String(pk.tmElemental), truthy(pk.tmFisico), pvp));
  const types = [esp.type1, esp.type2].filter(Boolean);
  let best: Dict = BASIC_MOVE;
  let bestScore = -1;
  for (const move of moves) {
    const score = _moveScore(move, level, st, types);
    if (score > bestScore) {
      best = move;
      bestScore = score;
    }
  }
  return best;
}

export function rating(pk: Dict, esp: Dict, level: number, pvp: boolean, factorScale = 1): number {
  const st = statsAt(pk, esp, level, factorScale);
  const move = bestMove(esp, level, st, pk, pvp);
  const atk = Math.max(st.atk, st.spAtk);
  const dfn = (st.def + st.spDef) / 2;
  const dps = (((2 * level) / 5 + 2) * (move.power || BASIC_MOVE.power) * atk) / 50 /
    (Math.max(400, move.cooldownMs || 2000) / 1000);
  return dps * Math.max(24, _round(st.hp * COMBAT_HP_MULT)) * dfn;
}

export function pvpPower(pk: Dict, esp: Dict | null): number {
  if (!esp || !truthy(esp)) return 1;
  return Math.max(1, _round(rating(pk, esp, arenaLevel(pk.level), true) / POWER_SCALE));
}

export function pvePower(pk: Dict, esp: Dict | null): number {
  if (!esp || !truthy(esp)) return 1;
  return Math.max(1, _round(rating(pk, esp, Math.max(1, pyInt(pk.level || 1)), false) / POWER_SCALE));
}

// tabuleiro: (cy, de, ate) de cada fileira
export const ROWS = [[13, 12, 17], [14, 11, 18], [15, 11, 18], [16, 13, 16], [17, 13, 16]];
export const HOUSES = ROWS.flatMap(([cy, from, to], row) =>
  Array.from({ length: to - from + 1 }, (_, col) => ({ row, col, cx: from + col, cy })))
  .map((cell, house) => ({ house, ...cell }));
export const TOTAL_HOUSES = HOUSES.length;
export const TEAM_MAX = 5;

export const _F0 = [2, 3, 1, 4, 0, 5];
export const _F1 = [9, 10, 8, 11, 7, 12, 6, 13];
export const _F2_MID = [17, 18, 16, 19];
export const _F2_SIDES = [15, 20];
export const _F2_ENDS = [14, 21];
export const _F2 = [..._F2_MID, ..._F2_SIDES, ..._F2_ENDS];
export const _F3 = [23, 24, 22, 25];
export const _F4 = [27, 28, 26, 29];
export const PRIORITY: Record<number, number[]> = {
  1: [..._F0, ..._F1, ..._F2, ..._F3, ..._F4],
  2: [..._F1, ..._F2, ..._F0, ..._F3, ..._F4],
  3: [..._F2_MID, ..._F3, ..._F2_SIDES, ..._F4, ..._F2_ENDS, ..._F1, ..._F0],
  4: [..._F3, ..._F2, ..._F4, ..._F1, ..._F0],
};

/** Alcance no tabuleiro: 1 = corpo a corpo; 2 a 4 = a distância, pela folga do ataque especial. */
export function speciesRange(esp: Dict | null): number {
  if (!esp) return 1;
  try {
    const gap = pyFloat(esp.baseSpAtk) - Math.max(pyFloat(esp.baseAtk || 0), pyFloat(esp.baseHp || 0));
    return gap <= 0 ? 1 : gap < 25 ? 2 : gap < 50 ? 3 : 4;
  } catch {
    return 1;
  }
}

/** Respeita as casas pedidas e põe as demais pela prioridade do alcance. */
export function fillHouses(requested: unknown[], ranges: number[]): number[] {
  const used = new Set<number>();
  const picks = requested.slice(0, TEAM_MAX).map(cell => {
    if (!isInt(cell) || cell < 0 || cell >= TOTAL_HOUSES || used.has(cell)) return null;
    used.add(cell);
    return cell;
  });
  return picks.map((cell, index) => {
    if (cell !== null) return cell;
    const order = PRIORITY[Math.max(1, Math.min(4, ranges[index] ?? 1))];
    const free = order.find(c => !used.has(c))!;
    used.add(free);
    return free;
  });
}
