/**
 * "Vale a pena?" do Mercado: o lado do servidor só monta o candidato (os stats num nível) quando o anúncio não traz a
 * ficha. A simulação das hunts roda no navegador (o mesmo motor do Mapa); a comparação e a nota ficam na UI.
 *
 * Fórmula dos stats (Pokepédia, a mesma do pokeidleguide.io em js/jogo/stats.js):
 *   stat = arred( (base + refino + 2×IV) × nível/100 × qualidade^expoente × potência × (shiny ? 3 : 1) × (lendário ? 4 : 1) )
 */
import { pyFloat, pyInt, type Dict } from "@tavern/core";
import * as pw from "./pvp-power.ts";
import { IV_POR_STAT, MULT_LENDARIO, MULT_SHINY, POTENCIA_MAX, POTENCIA_MIN, QUALIDADE_MAX, QUALIDADE_MIN,
  _limitar, ehLendarioOuMitico, ivsDeSoma } from "./pokemon-calc.ts";

export interface Nascimento {
  ivs?: Record<string, number> | null;
  /** IV total (6 a 192), usado quando não há os seis IVs */
  iv?: number | null;
  qualidade?: number | null;
  potencia?: number | null;
  shiny?: boolean;
  refino?: Record<string, number> | null;
}

/** IVs completos: os seis informados (limitados a 1–32) ou o total repartido por igual. */
export function ivsDoNascimento(n: Nascimento): Record<string, number> {
  const base = n.ivs && Object.keys(n.ivs).length ? n.ivs : ivsDeSoma(n.iv ?? 6 * 16);
  return Object.fromEntries(pw.STATS.map((k) => [k, _limitar(Math.round(pyFloat(base[k] || IV_POR_STAT[0])), IV_POR_STAT[0], IV_POR_STAT[1])]));
}

/** Os seis stats no nível `level`, como a ficha do jogo mostra. */
export function statsNoNivel(esp: Dict, n: Nascimento, level: number): Record<string, number> {
  const ivs = ivsDoNascimento(n);
  const q = _limitar(pyFloat(n.qualidade || 1), QUALIDADE_MIN, QUALIDADE_MAX);
  const p = _limitar(Math.round(pyFloat(n.potencia || POTENCIA_MIN)), POTENCIA_MIN, POTENCIA_MAX);
  const mult = pw.potencyMult(p) * (n.shiny ? MULT_SHINY : 1) * (ehLendarioOuMitico(esp.pokeId) ? MULT_LENDARIO : 1);
  const nv = Math.max(1, pyInt(level || 1));
  return Object.fromEntries(pw.STATS.map((k) => {
    const refino = Math.max(0, Math.round(pyFloat(n.refino?.[k] || 0)));
    return [k, Math.round(((esp[pw.BASE_FIELD[k]] ?? 0) + refino + 2 * ivs[k]) * (nv / 100) * q ** pw.QUALITY_EXPO[k] * mult)];
  }));
}

/** A ficha mínima que o motor de hunt lê (mesmo formato de /api/accounts/:id/sheet). */
export function fichaCandidato(esp: Dict, n: Nascimento, level: number): Dict {
  const nv = Math.max(1, pyInt(level || 1));
  return {
    id: 0, speciesId: esp.pokeId, nome: esp.name ?? null, looktype: esp.looktype ?? null, level: nv,
    shiny: !!n.shiny, quality: _limitar(pyFloat(n.qualidade || 1), QUALIDADE_MIN, QUALIDADE_MAX),
    potencia: _limitar(Math.round(pyFloat(n.potencia || POTENCIA_MIN)), POTENCIA_MIN, POTENCIA_MAX),
    ivs: ivsDoNascimento(n), refino: n.refino ?? {}, stats: statsNoNivel(esp, n, nv), tmAoe: false,
    tipos: [esp.type1, esp.type2].filter(Boolean),
  };
}
