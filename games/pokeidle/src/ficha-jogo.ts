/**
 * Os dados da ficha "Copiar p/ ChatGPT" como o cliente do jogo os monta (`copiarFichaParaGpt` em pokeidle.io/app.js).
 * A UI só formata o texto (apps/ui/src/lib/fichaGpt.ts); aqui ficam as regras de cada campo, para a cópia sair igual
 * à do jogo: o nome exibido (apelido), o número da Pokédex, lendário, nota, poder de referência, refino e HP.
 */
import { isDict, pyInt, sum, truthy, type Dict } from "@tavern/core";
import { FORMA_DEX } from "./formas.ts";
import { ancestraisDe, basesDaEspecie, ehEspelhoFantasma, ehLendarioOuMitico, faixaDaNota, notaPokemon, POTENCIA_MAX, POTENCIA_MIN } from "./pokemon-calc.ts";
import * as pw from "./pvp-power.ts";

/** O que o jogo recebe no `welcome` e usa na ficha. Faltando, valem os padrões do cliente do jogo. */
export interface FichaCfg {
  potencias?: unknown;
  multShinyStats?: unknown;
  refino?: unknown;
  outlandDex?: unknown;
}

type Species = Record<number, Dict> | ReadonlyMap<number, Dict>;

const APELIDO_MAX = 16;
const IV_REFERENCIA = 16;
const STATS_REFINAVEIS = ["hp", "atk", "def", "spAtk", "spDef"];
const REFINO_PASSO = 1;
const REFINO_TETO_TECNICO = 9999;

/** `normalizarApelido` do jogo (shared/apelido-pokemon.mjs). */
export function normalizarApelido(valor: unknown): string {
  if (typeof valor !== "string") return "";
  const bruto = valor.length > APELIDO_MAX * 4 ? valor.slice(0, APELIDO_MAX * 4 + 1) : valor;
  return bruto.replace(/\s+/g, " ").trim();
}

/** A ordem dos tipos que o catálogo do jogo traz trocada e o cliente corrige (shared/ajustes-especie-espelho.mjs). */
const AJUSTE_TIPOS: Record<number, [string, string | null]> = { 448: ["FIGHTING", "STEEL"] };

const ehMega = (id: number) => id > 3000 && id < 4000;
const ehOutland = (id: number) => id >= 2001 && id < 2059;

/** `dexExibicao` do jogo: o número que a ficha mostra depois de "#". */
export function dexExibicao(pokeId: number, outlandDex: unknown): number {
  if (ehOutland(pokeId)) {
    const mapa = isDict(outlandDex) && isDict(outlandDex.pokeToDex) ? outlandDex.pokeToDex : null;
    const dex = mapa?.[pokeId];
    if (dex != null) return Number(dex);
  }
  return pokeId <= 1025 || ehMega(pokeId) || FORMA_DEX[pokeId] != null ? pokeId : pokeId % 1000;
}

/** `multDaPotencia` do jogo: o bônus vem do `welcome.potencias` ([{ n, bonus }]); sem a tabela, ×1. */
function multDaPotencia(n: number, potencias: unknown): number {
  const lista = Array.isArray(potencias) ? potencias.filter(isDict) : [];
  return 1 + (Number(lista.find((p) => p.n === n)?.bonus) || 0);
}

/** `poderDeReferencia` do jogo: o ⚔ que a ficha mostra quando o Pokémon não traz o próprio. */
function poderDeReferencia(esp: Dict, nivel: number, mult: number): number {
  return pw.STATS.reduce((s, k) => s + Math.round(((Number(esp[pw.BASE_FIELD[k]]) || 0) + 2 * IV_REFERENCIA) * (nivel / 100) * mult), 0);
}

/** O refino como a ficha do jogo mostra (`infoRefino`): o bônus na base de cada stat refinável. */
function refinoDaFicha(pk: Dict, cfg: unknown): Record<string, number> | null {
  const c = isDict(cfg) ? cfg : {};
  const stats = Array.isArray(c.stats) ? c.stats.map(String) : STATS_REFINAVEIS;
  const passo = Number(c.passo ?? REFINO_PASSO) || 0;
  let cru: unknown = pk.refino;
  if (typeof cru === "string") {
    try { cru = JSON.parse(cru); } catch { cru = null; }
  }
  const nivelDe = (k: string) => {
    if (!STATS_REFINAVEIS.includes(k) || !isDict(cru)) return 0;
    const n = Math.floor(Number(cru[k]) || 0);
    return n > 0 ? Math.min(REFINO_TETO_TECNICO, n) : 0;
  };
  const out = Object.fromEntries(stats.map((k) => [k, nivelDe(k) * passo]));
  return Object.values(out).some((v) => v > 0) ? out : null;
}

/** `notaDePokemon` do jogo, com o piso dos pré-evoluídos. */
function notaDaFicha(pk: Dict, esp: Dict, species: Species): number | null {
  const ivs = isDict(pk.ivs) && truthy(pk.ivs) ? pk.ivs : null;
  const iv = pk.iv ?? pk.ivTotal ?? (ivs ? sum(Object.values(ivs).map((v) => Number(v) || 0)) : null);
  if (iv == null || !Number.isFinite(Number(iv))) return null;
  const basesLimites = basesDaEspecie(esp);
  return notaPokemon({
    iv: Math.round(Number(iv)),
    ivs,
    qualidade: Number(pk.quality ?? pk.qualidade) || 1,
    potencia: Math.min(POTENCIA_MAX, Math.max(POTENCIA_MIN, Number(pk.potencia) || 1)),
    shiny: truthy(pk.shiny),
    bases: truthy(pk.refino) ? pw.bases(esp, pk.refino) : basesLimites,
    basesLimites,
    ancestrais: ancestraisDe(esp, species),
  }).nota;
}

/**
 * `especieDe` do jogo: pelo id e, se ele não estiver no catálogo do jogo (as cópias fantasma, como Hoenn com o número
 * antigo), pelo nome.
 */
function especieDoJogo(pk: Dict, esp: Dict | null, species: Species): Dict | null {
  if (esp && !ehEspelhoFantasma(pyInt(esp.pokeId))) return esp;
  const nome = String(pk.nome ?? esp?.name ?? "");
  const todas = "values" in species ? [...species.values()] : Object.values(species);
  return todas.find((e) => e.name === nome && !ehEspelhoFantasma(pyInt(e.pokeId))) ?? null;
}

/** Os campos da ficha que dependem das regras do jogo. `null` sem a espécie no catálogo. */
export function fichaDoJogo(pk: Dict, espDoTavern: Dict | null, species: Species, cfg: FichaCfg = {}): Dict | null {
  const esp = especieDoJogo(pk, espDoTavern, species);
  if (!esp) return null;
  const pokeId = pyInt(esp.pokeId);
  const lendario = ehLendarioOuMitico(pokeId);
  const nivel = Number(pk.level ?? 1) || 1;
  const potencia = Number(pk.potencia) || 1;
  const multShiny = cfg.multShinyStats != null ? Number(cfg.multShinyStats) : 3;
  const mult = multDaPotencia(potencia, cfg.potencias) * (pk.shiny ? multShiny : 1) * (lendario ? 4 : 1);
  const apelido = normalizarApelido(pk.apelido);
  const nota = notaDaFicha(pk, esp, species);
  return {
    nome: apelido || String(pk.nome ?? "") || esp.name,
    especie: esp.name,
    apelido: apelido || null,
    dex: dexExibicao(pokeId, cfg.outlandDex),
    tipos: Array.isArray(pk.tipos) && pk.tipos.length ? pk.tipos : AJUSTE_TIPOS[pokeId] ?? [esp.type1, esp.type2],
    lendario,
    bases: Object.fromEntries(pw.STATS.map((k) => [k, Number(esp[pw.BASE_FIELD[k]]) || 0])),
    refino: refinoDaFicha(pk, cfg.refino),
    nota,
    faixa: nota != null ? faixaDaNota(nota) : null,
    poder: pk.poder ?? poderDeReferencia(esp, nivel, mult),
    hpCombate: pk.maxHp ?? null,
  };
}
