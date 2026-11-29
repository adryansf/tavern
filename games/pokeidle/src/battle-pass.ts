/**
 * Passe de Batalha do jogo: quando a conta pode resgatar o dia.
 *
 * A trilha de prêmios (30 dias, grátis e premium) mora no painel (web/src/lib/pass.ts); aqui fica só a regra que o
 * servidor usa para não mandar um resgate que o jogo vai recusar. Port de `shared/passe-batalha.mjs` do cliente
 * oficial. O cliente resgata com `{"t": "passe.resgatar"}` e o jogo responde `{"t": "passe", "resgate": {...}}`.
 */
import { floorDiv, isDict, isInt, pyFloat } from "@tavern/core";

export const PASSE_DIAS = 30;
export const PASSE_NIVEL_MIN = 10;
export const PASSE_FUSO_MS = 3 * 60 * 60_000; // o dia do passe vira à meia-noite de Brasília
export const DIA_MS = 24 * 60 * 60_000;

export function diaDoPasse(ms: number): number {
  return floorDiv(pyFloat(ms) - PASSE_FUSO_MS, DIA_MS);
}

export function _int(value: unknown): number | null {
  const n = pyFloat(value, NaN);
  return isInt(n) ? n : null;
}

export function podeResgatar(passe: unknown, agoraMs: number): boolean {
  const p = isDict(passe) ? passe : {};
  const hoje = diaDoPasse(agoraMs);
  const ultimo = _int(p.ultimo);
  const degrau = _int(p.degrau) || 0;
  if (!(ultimo === hoje && degrau >= 1)) return true;
  return (p.vipAte || 0) > agoraMs && _int(p.ultimoVip) !== hoje;
}

export function passePublico(passe: unknown) {
  if (!isDict(passe)) return null;
  return Object.fromEntries(["ultimo", "degrau", "ultimoVip", "vipAte", "ciclos", "total", "vipPegos"]
    .map(k => [k, passe[k] ?? null]));
}
