/**
 * Calculadora de Pokémon da ficha: nota de nascença (0 a 10), potencial na evolução final e peso de cada fator.
 *
 * Porta da fórmula do cliente do jogo (`shared/nota-pokemon.mjs` e a tela da calculadora). A nota mede quão forte o
 * Pokémon NASCEU em comparação com os outros da MESMA espécie: IV, qualidade, potência e shiny entram numa soma de
 * stats de nascença, que vira nota numa escala logarítmica entre o pior e o melhor nascimento possíveis da espécie.
 * Treinar não muda a nota.
 */
import { floorDiv, isDict, pyFloat, pyInt, pyMod, sorted, sum, truthy, type Dict } from "@tavern/core";
import { ELOS_EXTRAS, RAMIFICADAS } from "./evolucoes-ramificadas.ts";
import { FORMA_DEX } from "./formas.ts";
import * as pw from "./pvp-power.ts";

export const STAT_KEYS = pw.STATS;
export const IV_POR_STAT = [1, 32] as const;
export const IV_MIN = 6 * IV_POR_STAT[0];
export const IV_MAX = 6 * IV_POR_STAT[1];
export const QUALIDADE_MIN = 0.8;
export const QUALIDADE_MAX = 1.8;
export const POTENCIA_MIN = 1;
export const POTENCIA_MAX = 5;
export const MULT_SHINY = 3;
export const MULT_LENDARIO = 4;
export const REF_BASE = Object.fromEntries(STAT_KEYS.map(k => [k, 80]));
export const GANHO_MIN_EVOLUCAO = 0.1; // evoluir nunca derruba a nota do pré-evoluído
export const MERCADO_NOTA_MIN = 3.5;
export const PODER_ESCALA_NIVEL = 10;
export const FAIXAS = [
  ["extremamente-fraco", 1], ["fraco", 2], ["mediano", 3], ["razoavel", 4], ["bom", 5],
  ["forte", 6], ["poderoso", 7], ["mitico", 8], ["legendario", 9], ["divino", 10],
] as const;
export const MEGA_FAIXA = [3000, 4000] as const; // pokeIds das formas Mega (3000 + dex)
export const OUTLAND_MIN = 13000;
export const LENDARIO_DEX = new Set([
  377, 378, 379, 380, 381, 382, 383, 384, 480, 481, 482, 483, 484, 485, 486, 487, 488,
  638, 639, 640, 641, 642, 643, 644, 645, 646, 716, 717, 718, 772, 773,
  785, 786, 787, 788, 789, 790, 791, 792, 793, 794, 795, 796, 797, 798, 799, 800, 803, 804, 805, 806,
  888, 889, 890, 891, 892, 894, 895, 896, 897, 898, 905,
  1001, 1002, 1003, 1004, 1007, 1008, 1009, 1010, 1014, 1015, 1016, 1017, 1020, 1021, 1022, 1023, 1024,
]);
export const MITICO_DEX = new Set([385, 386, 489, 490, 491, 492, 493, 647, 648, 649, 719, 720, 721, 801, 802, 807, 808, 809, 893, 1025]);
export const KANTO_JOHTO_RAROS = new Set([144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251, 494]);

export function _limitar(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function ehLendarioOuMitico(pokeId: unknown): boolean {
  const i = pyInt(pokeId, NaN);
  // As formas valem pela espécie base, como no jogo (Deoxys Attack, Giratina Origin, Galarian Articuno…).
  const dex = FORMA_DEX[i] ?? (i >= OUTLAND_MIN ? pyMod(i, 1000) : MEGA_FAIXA[0] <= i && i < MEGA_FAIXA[1] ? i - 3000 : i);
  return LENDARIO_DEX.has(dex) || MITICO_DEX.has(dex) || KANTO_JOHTO_RAROS.has(dex);
}

export function ivsDeSoma(soma: unknown): Record<string, number> {
  const s = _limitar(pw._round(pyFloat(soma || IV_MIN)), IV_MIN, IV_MAX);
  const med = floorDiv(s, 6);
  const rest = pyMod(s, 6);
  return Object.fromEntries(STAT_KEYS.map((key, i) => [key, med + Number(i < rest)]));
}

export function _bases(b: Dict | null): Record<string, number> {
  return Object.fromEntries(STAT_KEYS.map(k => [k, b?.[k] ?? REF_BASE[k]]));
}

export function basesDaEspecie(esp: Dict | null): Record<string, number> | null {
  if (!esp || !truthy(esp)) return null;
  return Object.fromEntries(STAT_KEYS.map(k => [k, esp[pw.BASE_FIELD[k]] || 0]));
}

interface BirthOptions {
  iv?: unknown;
  ivs?: Dict | null;
  qualidade: unknown;
  potencia: unknown;
  shiny?: boolean;
  lendario?: boolean;
  bases?: Dict | null;
}

export function somaNascimento({ iv = null, ivs = null, qualidade, potencia, shiny = false, lendario = false,
  bases = null }: BirthOptions): number {
  const b = _bases(bases);
  ivs ??= ivsDeSoma(iv);
  const q = _limitar(pyFloat(qualidade || 1), QUALIDADE_MIN, QUALIDADE_MAX);
  const p = _limitar(pw._round(pyFloat(potencia || POTENCIA_MIN)), POTENCIA_MIN, POTENCIA_MAX);
  const mult = pw.potencyMult(p) * (shiny ? MULT_SHINY : 1) * (lendario ? MULT_LENDARIO : 1);
  return sum(STAT_KEYS.map(k => pw._round((b[k] + 2 * pyFloat(ivs[k] || IV_POR_STAT[0])) * q ** pw.QUALITY_EXPO[k] * mult)));
}

/** Quanto cada stat pesa na soma de nascença (para ver onde o Pokémon é forte). */
export function fatiasPorStat({ ivs, qualidade, potencia, shiny, bases }: BirthOptions & { ivs: Dict }) {
  const b = _bases(bases ?? null);
  const q = _limitar(pyFloat(qualidade || 1), QUALIDADE_MIN, QUALIDADE_MAX);
  const p = _limitar(pw._round(pyFloat(potencia || POTENCIA_MIN)), POTENCIA_MIN, POTENCIA_MAX);
  const mult = pw.potencyMult(p) * (shiny ? MULT_SHINY : 1);
  const partes = STAT_KEYS.map(key => ({ key, valor: pw._round((b[key] + 2 * pyFloat(ivs[key] || 1)) * q ** pw.QUALITY_EXPO[key] * mult) }));
  const div = sum(partes.map(x => x.valor)) || 1;
  return sorted(partes.map(x => ({ ...x, pct: x.valor / div })), x => [-x.pct, -x.valor]);
}

export function _limitesForca(bases: Dict | null = null): [number, number] {
  const lo = somaNascimento({ iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, bases });
  const hi = somaNascimento({ iv: IV_MAX, qualidade: QUALIDADE_MAX, potencia: POTENCIA_MAX, shiny: true, bases });
  return [Math.max(1, lo), Math.max(lo + 1, hi)];
}

export function _notaDeForca(soma: number, [lo, hi]: [number, number]): number {
  const s = _limitar(pyFloat(soma || lo), lo, hi);
  if (hi <= lo) return 0;
  const bruta = 10 * (Math.log(Math.max(1, s)) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
  return pw._round(_limitar(bruta, 0, 10) * 1000) / 1000;
}

export function _scoreForca({ limitesRef = true, ...p }: Partial<BirthOptions> & { limitesRef?: boolean } = {}): number {
  const args = { iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, shiny: false, ...p };
  const limites = _limitesForca(limitesRef ? null : args.bases ?? null);
  return _limitar(_notaDeForca(somaNascimento(args), limites) / 10, 0, 1);
}

export function _limitesScoreEspecie(bases: Dict | null): [number, number] {
  const lo = _scoreForca({ iv: IV_MIN, qualidade: QUALIDADE_MIN, potencia: POTENCIA_MIN, bases });
  const hi = _scoreForca({ iv: IV_MAX, qualidade: QUALIDADE_MAX, potencia: POTENCIA_MAX, shiny: true, bases });
  return [lo, Math.max(lo, hi)];
}

export function _notaDeScore(score: number, [lo, hi]: [number, number]): number {
  const s = _limitar(pyFloat(score || lo), lo, hi);
  if (hi <= lo) return 0;
  return pw._round(10 * (s - lo) / (hi - lo) * 1000) / 1000;
}

export function faixaDaNota(n: unknown): string {
  const value = pyFloat(n, NaN);
  if (Number.isNaN(value)) return FAIXAS[0][0];
  return FAIXAS.find(([, ate]) => value <= ate)?.[0] ?? "divino";
}

/** De onde vem a nota: quanto da força vem de IV, qualidade, potência e shiny (soma 100%). */
export function _eixos(args: BirthOptions): Record<string, number> {
  const logAtual = Math.log(somaNascimento(args));
  const ganho = (patch: Partial<BirthOptions>) => Math.max(0, logAtual - Math.log(Math.max(1, somaNascimento({ ...args, ...patch }))));
  const d = { iv: ganho({ ivs: ivsDeSoma(IV_MIN) }), qualidade: ganho({ qualidade: QUALIDADE_MIN }),
    potencia: ganho({ potencia: POTENCIA_MIN }), shiny: ganho({ shiny: false }) };
  const total = sum(Object.values(d));
  const div = total > 1e-9 ? total : 1;
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v / div]));
}

interface Ancestor {
  bases: Dict | null;
  passos?: number;
}

export function notaPokemon({ iv = null, ivs = null, qualidade, potencia, shiny = false, bases = null,
  basesLimites = null, ancestrais = null }: Omit<BirthOptions, "lendario"> &
  { basesLimites?: Dict | null; ancestrais?: Ancestor[] | null }) {
  const limitesEsp = _limitesScoreEspecie(truthy(basesLimites) ? basesLimites : bases);
  const args = { iv, ivs, qualidade, potencia, shiny, bases };
  let nota = _notaDeScore(_scoreForca(args), limitesEsp);
  for (const anc of ancestrais ?? []) {
    const scoreAnc = _scoreForca({ ...args, bases: anc.bases });
    const piso = Math.min(10, _notaDeScore(scoreAnc, _limitesScoreEspecie(anc.bases)) + (anc.passos || 1) * GANHO_MIN_EVOLUCAO);
    nota = Math.max(nota, piso);
  }
  nota = pw._round(nota * 1000) / 1000;
  return { nota, faixa: faixaDaNota(nota), eixos: _eixos({ ...args, iv: iv ?? IV_MIN }) };
}

/** Espécies jogáveis: com sprite próprio do jogo. */
export function _temArte(esp: Dict): boolean {
  const lt = esp.looktype || 1;
  if (lt <= 1) return false;
  const id = pyInt(esp.pokeId || 0);
  if ((MEGA_FAIXA[0] <= id && id < MEGA_FAIXA[1]) || id >= OUTLAND_MIN) return true;
  return !(1000 <= id && id < 13000 && lt !== 60000 + id);
}

type Species = Record<number, Dict> | ReadonlyMap<number, Dict>;
type Lookup = (id: number) => Dict | null | undefined;

function speciesEntries(species: Species): Iterable<Dict> {
  return "values" in species ? species.values() : Object.values(species);
}

function speciesById(species: Species, id: number): Dict | undefined {
  return "get" in species ? species.get(id) : species[id];
}

/** Outland do jogo (2001+): o cliente zera a evolução dessas espécies. */
const ehOutland = (id: number) => id >= 2001 && id < 2059;
/** Cópias que o cliente do jogo tira do catálogo (espelho antigo, Hoenn com o número antigo, faixa 14000). */
export const ehEspelhoFantasma = (id: number) =>
  (id >= 10000 && id < 10501) || (id >= 13000 && id < 14000) || (id >= 14000 && id < 15000);

/** A evolução simples da espécie como o jogo monta o catálogo: a do arquivo ou, se faltar, um dos elos extras. */
function evolucaoDoJogo(esp: Dict, buscar: Lookup): [number, number] {
  const id = pyInt(esp.pokeId);
  if (ehOutland(id)) return [0, 0];
  if (esp.evolvesToId) return [esp.evolvesToId, esp.evolveLevel];
  const elo = ELOS_EXTRAS.find(([de, para]) => de === id && buscar(para));
  return elo ? [elo[1], elo[2]] : [0, 0];
}

export function _destinos(esp: Dict, buscar: Lookup) {
  const out: Array<{ pokeId: number; nivel: number; especie: Dict }> = [];
  function juntar(pid: number, nivel: number) {
    const alvo = pid ? buscar(pid) : null;
    if (alvo && truthy(alvo) && !out.some(d => d.pokeId === pid)) out.push({ pokeId: pid, nivel: nivel || 0, especie: alvo });
  }
  for (const [pid, nivel] of RAMIFICADAS[esp.pokeId] ?? []) juntar(pid, nivel);
  const [para, nivel] = evolucaoDoJogo(esp, buscar);
  juntar(para, nivel);
  return out;
}

export function evolucoesFinais(esp: Dict, buscar: Lookup): Dict[] {
  const finais = new Map<number, Dict>();
  function dfs(e: Dict, raiz: boolean, vistos: ReadonlySet<number>) {
    const proximos = _destinos(e, buscar).filter(d => _temArte(d.especie) && !vistos.has(d.pokeId));
    if (!proximos.length) {
      if (!raiz) finais.set(e.pokeId, e);
      return;
    }
    const caminho = new Set([...vistos, e.pokeId]);
    for (const d of proximos) dfs(d.especie, false, caminho);
  }
  dfs(esp, true, new Set());
  return [...finais.values()];
}

/**
 * Pré-evoluídos (todos os degraus acima) com a distância em passos, para o piso da nota. Mesma regra do jogo
 * (shared/linhagem-nota.mjs): as cópias fantasma não contam, e só entra quem tem os seis stats-base.
 */
export function ancestraisDe(esp: Dict, species: Species): Ancestor[] {
  const buscar = (pid: number) => (ehEspelhoFantasma(pid) ? undefined : speciesById(species, pid));
  const pais = new Map<number, number[]>();
  for (const e of speciesEntries(species)) {
    if (ehEspelhoFantasma(pyInt(e.pokeId))) continue;
    for (const d of _destinos(e, buscar)) {
      const parents = pais.get(d.pokeId) ?? [];
      parents.push(e.pokeId);
      pais.set(d.pokeId, parents);
    }
  }
  const out: Ancestor[] = [];
  const visto = new Set<number>([esp.pokeId]);
  let camada = [...(pais.get(esp.pokeId) ?? [])];
  for (let passos = 1; passos <= 12 && camada.length; passos++) {
    const proxima: number[] = [];
    for (const p of camada) {
      if (visto.has(p)) continue;
      visto.add(p);
      const bases = basesDaEspecie(buscar(p) ?? null);
      if (bases && Object.values(bases).every(v => Number.isFinite(Number(v)) && Number(v) > 0)) out.push({ bases, passos });
      proxima.push(...(pais.get(p) ?? []));
    }
    camada = proxima;
  }
  return out;
}

export function _proximaFaixa(nota: number) {
  const i = FAIXAS.findIndex(([, ate]) => nota <= ate);
  if (i < 0 || i + 1 >= FAIXAS.length) return null;
  return { faixa: FAIXAS[i + 1][0], falta: Math.max(0.001, FAIXAS[i][1] - nota + 0.001) };
}

export function _mercadoOk(nota: number | null, { shiny, potencia, lendario }: { shiny: boolean; potencia: number; lendario: boolean }): boolean {
  return lendario || shiny || potencia >= POTENCIA_MAX || (nota !== null && nota >= MERCADO_NOTA_MIN - 1e-9);
}

/** ⚔ do ranking: nível × 10 × a força de nascença (0 a 1). */
export function poderRanking(pk: Dict, esp: Dict, { nivel, lendario }: { nivel: number; lendario: boolean }): number {
  const score = _scoreForca({ iv: sum(Object.values(pk.ivs || {}).map(v => pyInt(v || 0))) || IV_MIN,
    ivs: pk.ivs, qualidade: pyFloat(pk.quality || 1), potencia: pyInt(pk.potencia || 1), shiny: truthy(pk.shiny),
    lendario, bases: pw.bases(esp, pk.refino) });
  return Math.max(1, pw._round(Math.max(1, nivel) * PODER_ESCALA_NIVEL * score));
}

export function calculadora(pk: Dict, esp: Dict | null, species: Species): Dict | null {
  const ivs = pk.ivs;
  if (esp === null || !isDict(ivs) || !truthy(ivs)) return null;
  const ivTotal = sum(Object.values(ivs).map(v => pyInt(v || 0)));
  const q = pyFloat(pk.quality || 1);
  const pot = pyInt(_limitar(pk.potencia || 1, POTENCIA_MIN, POTENCIA_MAX));
  const shiny = truthy(pk.shiny);
  const lend = ehLendarioOuMitico(esp.pokeId);
  const refino = pk.refino;
  const baseEsp = basesDaEspecie(esp);
  const nivel = Math.max(1, pyInt(pk.level || 1));

  function projetar(alvo: Dict) {
    const b = basesDaEspecie(alvo);
    return notaPokemon({ iv: ivTotal, ivs, qualidade: q, potencia: pot, shiny,
      bases: truthy(refino) ? pw.bases(alvo, refino) : b, basesLimites: b, ancestrais: ancestraisDe(alvo, species) });
  }

  const out: Dict = { lendario: lend, ivTotal, mercadoMin: MERCADO_NOTA_MIN };
  if (!lend) {
    const r = projetar(esp);
    Object.assign(out, r, { proxima: _proximaFaixa(r.nota),
      mercado: _mercadoOk(r.nota, { shiny, potencia: pot, lendario: false }) });
    out.stats = fatiasPorStat({ ivs, qualidade: q, potencia: pot, shiny, bases: baseEsp });
    out.finais = sorted(evolucoesFinais(esp, pid => speciesById(species, pid)), a => String(a.name ?? "None")).map(alvo => {
      const p = projetar(alvo);
      return { pokeId: alvo.pokeId, name: alvo.name ?? null, looktype: alvo.looktype ?? null,
        nota: p.nota, faixa: p.faixa, mercado: _mercadoOk(p.nota, { shiny, potencia: pot, lendario: ehLendarioOuMitico(alvo.pokeId) }) };
    });
  }
  const multPot = pw.potencyMult(pot);
  out.combate = { mult: multPot * (shiny ? MULT_SHINY : 1) * (lend ? MULT_LENDARIO : 1),
    potencia: multPot, shiny: shiny ? MULT_SHINY : null, lendario: lend ? MULT_LENDARIO : null,
    poderRanking: poderRanking(pk, esp, { nivel, lendario: lend }),
    poderGinasio: pw.pvpPower(pk, esp), nivelGinasio: pw.arenaLevel(nivel) };
  return out;
}
