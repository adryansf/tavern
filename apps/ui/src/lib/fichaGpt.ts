/**
 * A ficha "Copiar p/ ChatGPT" no mesmo formato do botão do jogo (`fichaPokemonEmTexto`, em pokeidle.io/ficha-gpt.mjs).
 * O texto precisa sair igual ao do jogo porque outras ferramentas leem essa cópia (a calculadora de hunt do
 * PokéIdle Guide, por exemplo). Por isso os números saem sempre no formato do jogo, `1,879` (en-US), qualquer que
 * seja o idioma do app: com `1.879` a calculadora lia 1,879 e indicava uma hunt fraca demais.
 *
 * As constantes abaixo são as do jogo (shared/nota-pokemon.mjs, shared/tm-elemental.mjs, shared/cooldown-golpes.mjs).
 */
export type FichaLang = "pt" | "en" | "es";

const BONUS_POTENCIA = [0, 0.05, 0.1, 0.25, 1];
const EXPO_QUALIDADE = { hp: 0.95, atk: 0.8 };
const IV_POR_STAT = { min: 1, max: 32 };
const IV_MIN = 6 * IV_POR_STAT.min;
const IV_MAX = 6 * IV_POR_STAT.max;
const QUALIDADE_MIN = 0.8;
const QUALIDADE_MAX = 1.8;
const MULT_SHINY_STATS = 3;
const MULT_LENDARIO_STATS = 4;

const TM_ELEMENTAL_POWER = 2800;
const TM_ELEMENTAL_POWER_PVP = 1800;
const FATOR_ZMOVE_INICIAL = 0.5;
const TM_ELEMENTAL_CD_MS = 60_000;
const TM_ELEMENTAL_RAIO = 1;
const ZMOVE_TROCA_COOLDOWN_MS = 5 * 60_000;
const SPEED_POTENCIAL_TETO_PCT = 7;
const SPEED_JOELHO = 120;

export const STAB_DANO = 1.5;
export const LADO_AREA_AOE = 11;
const LADO_AREA_ZMOVE = 2 * TM_ELEMENTAL_RAIO + 1;

const powerDoZmove = ({ pvp = false, inicial = false } = {}) => {
  const cheio = pvp ? TM_ELEMENTAL_POWER_PVP : TM_ELEMENTAL_POWER;
  return inicial ? Math.round(cheio * FATOR_ZMOVE_INICIAL) : cheio;
};
const potencialDoSpeed = (speedBase: number) => {
  const s = Math.max(0, Number(speedBase) || 0);
  return Math.min(SPEED_POTENCIAL_TETO_PCT, s <= SPEED_JOELHO ? s / 20 : 6 + (s - SPEED_JOELHO) / 40);
};
const ivDoSpeed = (iv: number) => Math.min(32, Math.max(1, Math.round(Number(iv) || 1)));
const descontoDoSpeedPct = (speedBase: number, ivSpeed: number) => potencialDoSpeed(speedBase) * (ivDoSpeed(ivSpeed) / 32);
const cooldownGolpeComSpeed = (cooldownMs: number, speedBase: number, ivSpeed: number) => {
  const base = Math.max(0, Number(cooldownMs) || 0);
  return base <= 0 ? base : Math.round(base * (1 - descontoDoSpeedPct(speedBase, ivSpeed) / 100));
};

const STATS = [["hp", "HP"], ["atk", "ATK"], ["def", "DEF"], ["spAtk", "SP.ATK"], ["spDef", "SP.DEF"], ["speed", "SPD"]] as const;

/** Inteiro como o jogo escreve: sempre en-US (1,879), nunca no idioma do app. */
const n = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v)).toLocaleString("en-US") : "—");
const d = (v: unknown, casas = 3) => (Number.isFinite(Number(v)) ? String(Number(Number(v).toFixed(casas))) : "—");
const ehNumero = (v: unknown) => v != null && v !== "" && Number.isFinite(Number(v));
const cel = (v: unknown) => String(v ?? "—").replace(/\|/g, "/").replace(/\s*\n+\s*/g, " ").trim() || "—";

interface Rotulos {
  titulo: (nome: string) => string;
  intro: string;
  secPokemon: string;
  especie: string;
  apelido: string;
  shiny: string;
  lendario: string;
  lendarioSim: (x: number) => string;
  sim: string;
  nao: string;
  nivel: string;
  potencia: string;
  potenciaBonus: (pct: number) => string;
  qualidade: string;
  qualidadePct: (pct: number) => string;
  ivTotal: string;
  de: string;
  nota: string;
  poder: string;
  hpCombate: string;
  hpCombateRegra: string;
  secStats: string;
  colStat: string;
  colBase: string;
  colRefino: string;
  colIv: string;
  colAtual: (nivel: string) => string;
  total: string;
  semIv: string;
  secTm: string;
  zmove: string;
  zmoveNenhum: string;
  zmoveTem: (tipo: string) => string;
  zmoveInicial: string;
  categoria: string;
  catEspecial: (st: string) => string;
  catFisico: (st: string) => string;
  catTroca: (min: number) => string;
  power: string;
  powerValor: (pve: string, pvp: string) => string;
  stab: string;
  stabValor: (x: string) => string;
  cooldown: string;
  cooldownValor: (s: string, c: { s: string; base: string; iv: string; pct: string } | null) => string;
  area: string;
  areaValor: (lado: number) => string;
  rotacao: string;
  aoe: string;
  aoeSim: (lado: number, ladoZm: number | null) => string;
  aoeNao: string;
  regraSpeed: (teto: number) => string;
  secRegra: string;
  regra: (r: { expo: { hp: string; atk: string }; potencias: string; shiny: number; lendario: number }) => string[];
}

const ROTULOS: Record<FichaLang, Rotulos> = {
  pt: {
    titulo: (nome) => `${nome} — ficha do PokeIdle`,
    intro: "Ficha de um pokemon do PokeIdle, um MMO idle de pokemon. Os números são os do jogo, que tem regras "
      + "próprias: use a regra de cálculo do fim desta ficha, e não a dos jogos oficiais.",
    secPokemon: "O pokemon",
    especie: "Espécie",
    apelido: "Apelido",
    shiny: "Shiny",
    lendario: "Lendário/Mítico",
    lendarioSim: (x) => `sim — ×${x} em todos os stats (a Calculadora não dá nota a lendário)`,
    sim: "sim",
    nao: "não",
    nivel: "Nível",
    potencia: "Potência",
    potenciaBonus: (pct) => (pct ? `+${pct}% em todos os stats` : "sem bônus"),
    qualidade: "Qualidade",
    qualidadePct: (pct) => `melhor que ${pct}% dos nascimentos`,
    ivTotal: "IV somado",
    de: "de",
    nota: "Nota da Calculadora",
    poder: "Poder (⚔)",
    hpCombate: "HP de combate",
    hpCombateRegra: "o HP do stat × 12",
    secStats: "Stats",
    colStat: "Stat",
    colBase: "Base da espécie",
    colRefino: "Refino",
    colIv: `IV (${IV_POR_STAT.min}–${IV_POR_STAT.max})`,
    colAtual: (nivel) => `Stat atual (nível ${nivel})`,
    total: "Total",
    semIv: "Esta ficha não traz o IV de cada stat (anúncio antigo).",
    secTm: "TMs e Z-Move",
    zmove: "Z-Move",
    zmoveNenhum: "nenhum (sem TM elemental)",
    zmoveTem: (tipo) => `Z-Move ${tipo} (o TM elemental de ${tipo}: golpe permanente, a mais dos golpes da espécie)`,
    zmoveInicial: "é o TM do Inicial (o dos 300.000 abates): um Z-Move com metade do dano de um Z-Move de disco",
    categoria: "Categoria",
    catEspecial: (st) => `Especial — o dano usa o SP.ATK deste pokemon${st} contra o SP.DEF do alvo`,
    catFisico: (st) => `Físico — o dano usa o ATK deste pokemon${st} contra a DEF do alvo`,
    catTroca: (min) => `o dono troca entre Físico e Especial na ficha (${min} min de espera entre trocas)`,
    power: "Power",
    powerValor: (pve, pvp) => `${pve} no PvE (hunt, Bosses e Raid) · ${pvp} no PvP (Ranqueado, Amistoso, Ginásio, `
      + "Guerra de Guilds, Campeonato e Treinamento)",
    stab: "STAB",
    stabValor: (x) => `sempre, ×${x} — o tipo do Z-Move é sempre um dos tipos do próprio pokemon`,
    cooldown: "Cooldown",
    cooldownValor: (s, c) => `${s} s antes do desconto do Speed`
      + (c ? `; neste pokemon, ${c.s} s (Speed base ${c.base} e IV de Speed ${c.iv}: desconto de ${c.pct}%)` : ""),
    area: "Área",
    areaValor: (lado) => `${lado}×${lado} centrada no alvo, na hunt; no PvP acerta só o alvo`,
    rotacao: "Entra na rotação de combate junto com os golpes da espécie.",
    aoe: "TM AoE",
    aoeSim: (lado, ladoZm) => `sim — na hunt, todos os golpes deste pokemon acertam em área (${lado}×${lado}, centro no herói)`
      + `${ladoZm ? `, e o Z-Move segue no ${ladoZm}×${ladoZm} do alvo` : ""}; no PvP cada golpe acerta um alvo só`,
    aoeNao: "não",
    regraSpeed: (teto) => "Desconto do Speed no cooldown dos golpes (o Z-Move inclusive): potencial = Speed base da espécie "
      + `÷ 20 até 120 (acima disso, 6 + (Speed base − 120) ÷ 40), no máximo ${teto}%; desconto = potencial × IV de Speed ÷ 32.`,
    secRegra: "Como o jogo calcula",
    regra: ({ expo, potencias, shiny, lendario }) => [
      "Stat = (base + refino + 2 × IV) × (nível ÷ 100) × qualidade^expoente × potência × shiny × lendário",
      `Expoente da qualidade: ${expo.hp} no HP e no SPD; ${expo.atk} no ATK, DEF, SP.ATK e SP.DEF`,
      `Potência: ${potencias}`,
      `Shiny: ×${shiny} em todos os stats`,
      `Lendário ou Mítico: ×${lendario} em todos os stats (vale pela espécie)`,
      `IV: de ${IV_POR_STAT.min} a ${IV_POR_STAT.max} em cada stat (${IV_MIN} a ${IV_MAX} somados) · `
        + `Qualidade: de ${d(QUALIDADE_MIN, 2)} a ${d(QUALIDADE_MAX, 2)}`,
      'O refino é o "+N" comprado com pedras: soma na base, antes do IV e de todo multiplicador.',
      "A Nota da Calculadora vai de 0 a 10 DENTRO da espécie: 0 é o pior nascimento possível dela, "
        + "10 é P5 + shiny + IV máximo. Evoluir nunca baixa a nota. Lendário não tem nota.",
    ],
  },
  en: {
    titulo: (nome) => `${nome} — PokeIdle sheet`,
    intro: "Sheet of a pokemon from PokeIdle, an idle pokemon MMO. The numbers are the game's own, and it has its "
      + "own rules: use the calculation rule at the end of this sheet, not the one from the official games.",
    secPokemon: "The pokemon",
    especie: "Species",
    apelido: "Nickname",
    shiny: "Shiny",
    lendario: "Legendary/Mythical",
    lendarioSim: (x) => `yes — ×${x} on every stat (the Calculator does not score legendaries)`,
    sim: "yes",
    nao: "no",
    nivel: "Level",
    potencia: "Potency",
    potenciaBonus: (pct) => (pct ? `+${pct}% on every stat` : "no bonus"),
    qualidade: "Quality",
    qualidadePct: (pct) => `better than ${pct}% of births`,
    ivTotal: "Total IV",
    de: "of",
    nota: "Calculator Score",
    poder: "Power (⚔)",
    hpCombate: "Battle HP",
    hpCombateRegra: "the HP stat × 12",
    secStats: "Stats",
    colStat: "Stat",
    colBase: "Species base",
    colRefino: "Refine",
    colIv: `IV (${IV_POR_STAT.min}–${IV_POR_STAT.max})`,
    colAtual: (nivel) => `Current stat (level ${nivel})`,
    total: "Total",
    semIv: "This sheet does not carry the IV of each stat (old listing).",
    secTm: "TMs and Z-Move",
    zmove: "Z-Move",
    zmoveNenhum: "none (no elemental TM)",
    zmoveTem: (tipo) => `Z-Move ${tipo} (the ${tipo} elemental TM: a permanent move, on top of the species' moves)`,
    zmoveInicial: "it is the Starter TM (the 300,000-kill one): a Z-Move with half the damage of a disk Z-Move",
    categoria: "Category",
    catEspecial: (st) => `Special — damage uses this pokemon's SP.ATK${st} against the target's SP.DEF`,
    catFisico: (st) => `Physical — damage uses this pokemon's ATK${st} against the target's DEF`,
    catTroca: (min) => `the owner switches between Physical and Special on the sheet (${min} min wait between switches)`,
    power: "Power",
    powerValor: (pve, pvp) => `${pve} in PvE (hunt, Bosses and Raid) · ${pvp} in PvP (Ranked, Friendly, Gym, `
      + "Guild War, Championship and Training)",
    stab: "STAB",
    stabValor: (x) => `always, ×${x} — the Z-Move type is always one of the pokemon's own types`,
    cooldown: "Cooldown",
    cooldownValor: (s, c) => `${s} s before the Speed discount`
      + (c ? `; on this pokemon, ${c.s} s (Speed base ${c.base} and Speed IV ${c.iv}: ${c.pct}% off)` : ""),
    area: "Area",
    areaValor: (lado) => `${lado}×${lado} centered on the target, in hunts; in PvP it hits only the target`,
    rotacao: "It joins the battle rotation together with the species' moves.",
    aoe: "AoE TM",
    aoeSim: (lado, ladoZm) => `yes — in hunts, every move of this pokemon hits an area (${lado}×${lado}, centered on the hero)`
      + `${ladoZm ? `, and the Z-Move keeps its own ${ladoZm}×${ladoZm} on the target` : ""}; in PvP every move hits a single target`,
    aoeNao: "no",
    regraSpeed: (teto) => "Speed discount on move cooldowns (the Z-Move included): potential = the species' Speed base "
      + `÷ 20 up to 120 (above that, 6 + (Speed base − 120) ÷ 40), at most ${teto}%; discount = potential × Speed IV ÷ 32.`,
    secRegra: "How the game calculates",
    regra: ({ expo, potencias, shiny, lendario }) => [
      "Stat = (base + refine + 2 × IV) × (level ÷ 100) × quality^exponent × potency × shiny × legendary",
      `Quality exponent: ${expo.hp} on HP and SPD; ${expo.atk} on ATK, DEF, SP.ATK and SP.DEF`,
      `Potency: ${potencias}`,
      `Shiny: ×${shiny} on every stat`,
      `Legendary or Mythical: ×${lendario} on every stat (by species)`,
      `IV: ${IV_POR_STAT.min} to ${IV_POR_STAT.max} per stat (${IV_MIN} to ${IV_MAX} in total) · `
        + `Quality: ${d(QUALIDADE_MIN, 2)} to ${d(QUALIDADE_MAX, 2)}`,
      'Refine is the "+N" bought with stones: it adds to the base, before the IV and every multiplier.',
      "The Calculator Score goes from 0 to 10 WITHIN the species: 0 is its worst possible birth, "
        + "10 is P5 + shiny + max IV. Evolving never lowers the score. Legendaries have no score.",
    ],
  },
  es: {
    titulo: (nome) => `${nome} — ficha de PokeIdle`,
    intro: "Ficha de un pokemon de PokeIdle, un MMO idle de pokemon. Los números son los del juego, que tiene reglas "
      + "propias: usa la regla de cálculo del final de esta ficha, y no la de los juegos oficiales.",
    secPokemon: "El pokemon",
    especie: "Especie",
    apelido: "Apodo",
    shiny: "Shiny",
    lendario: "Legendario/Mítico",
    lendarioSim: (x) => `sí — ×${x} en todos los stats (la Calculadora no da nota a legendarios)`,
    sim: "sí",
    nao: "no",
    nivel: "Nivel",
    potencia: "Potencia",
    potenciaBonus: (pct) => (pct ? `+${pct}% en todos los stats` : "sin bonus"),
    qualidade: "Calidad",
    qualidadePct: (pct) => `mejor que el ${pct}% de los nacimientos`,
    ivTotal: "IV total",
    de: "de",
    nota: "Nota de la Calculadora",
    poder: "Poder (⚔)",
    hpCombate: "HP de combate",
    hpCombateRegra: "el HP del stat × 12",
    secStats: "Stats",
    colStat: "Stat",
    colBase: "Base de la especie",
    colRefino: "Refinado",
    colIv: `IV (${IV_POR_STAT.min}–${IV_POR_STAT.max})`,
    colAtual: (nivel) => `Stat actual (nivel ${nivel})`,
    total: "Total",
    semIv: "Esta ficha no trae el IV de cada stat (anuncio antiguo).",
    secTm: "TMs y Z-Move",
    zmove: "Z-Move",
    zmoveNenhum: "ninguno (sin TM elemental)",
    zmoveTem: (tipo) => `Z-Move ${tipo} (el TM elemental de ${tipo}: movimiento permanente, además de los de la especie)`,
    zmoveInicial: "es el TM del Inicial (el de las 300.000 derrotas): un Z-Move con la mitad del daño de un Z-Move de disco",
    categoria: "Categoría",
    catEspecial: (st) => `Especial — el daño usa el SP.ATK de este pokemon${st} contra el SP.DEF del objetivo`,
    catFisico: (st) => `Físico — el daño usa el ATK de este pokemon${st} contra la DEF del objetivo`,
    catTroca: (min) => `el dueño cambia entre Físico y Especial en la ficha (${min} min de espera entre cambios)`,
    power: "Power",
    powerValor: (pve, pvp) => `${pve} en PvE (hunt, Bosses y Raid) · ${pvp} en PvP (Clasificatoria, Amistoso, Gimnasio, `
      + "Guerra de Guilds, Campeonato y Entrenamiento)",
    stab: "STAB",
    stabValor: (x) => `siempre, ×${x} — el tipo del Z-Move es siempre uno de los tipos del propio pokemon`,
    cooldown: "Cooldown",
    cooldownValor: (s, c) => `${s} s antes del descuento del Speed`
      + (c ? `; en este pokemon, ${c.s} s (Speed base ${c.base} e IV de Speed ${c.iv}: descuento del ${c.pct}%)` : ""),
    area: "Área",
    areaValor: (lado) => `${lado}×${lado} centrada en el objetivo, en la hunt; en PvP golpea solo al objetivo`,
    rotacao: "Entra en la rotación de combate junto con los movimientos de la especie.",
    aoe: "TM AoE",
    aoeSim: (lado, ladoZm) => `sí — en la hunt, todos los movimientos de este pokemon golpean en área (${lado}×${lado}, centro en el héroe)`
      + `${ladoZm ? `, y el Z-Move sigue con su ${ladoZm}×${ladoZm} en el objetivo` : ""}; en PvP cada movimiento golpea a un solo objetivo`,
    aoeNao: "no",
    regraSpeed: (teto) => "Descuento del Speed en el cooldown de los movimientos (el Z-Move incluido): potencial = Speed base de la "
      + `especie ÷ 20 hasta 120 (por encima, 6 + (Speed base − 120) ÷ 40), como máximo ${teto}%; descuento = potencial × IV de Speed ÷ 32.`,
    secRegra: "Cómo calcula el juego",
    regra: ({ expo, potencias, shiny, lendario }) => [
      "Stat = (base + refinado + 2 × IV) × (nivel ÷ 100) × calidad^exponente × potencia × shiny × legendario",
      `Exponente de la calidad: ${expo.hp} en HP y SPD; ${expo.atk} en ATK, DEF, SP.ATK y SP.DEF`,
      `Potencia: ${potencias}`,
      `Shiny: ×${shiny} en todos los stats`,
      `Legendario o Mítico: ×${lendario} en todos los stats (por especie)`,
      `IV: de ${IV_POR_STAT.min} a ${IV_POR_STAT.max} por stat (${IV_MIN} a ${IV_MAX} en total) · `
        + `Calidad: de ${d(QUALIDADE_MIN, 2)} a ${d(QUALIDADE_MAX, 2)}`,
      'El refinado es el "+N" comprado con piedras: suma en la base, antes del IV y de todo multiplicador.',
      "La Nota de la Calculadora va de 0 a 10 DENTRO de la especie: 0 es su peor nacimiento posible, "
        + "10 es P5 + shiny + IV máximo. Evolucionar nunca baja la nota. Los legendarios no tienen nota.",
    ],
  },
};

/** Os nomes das faixas da nota como o jogo escreve (i18n do jogo, chaves calc.faixa.*). */
const FAIXAS: Record<FichaLang, Record<string, string>> = {
  pt: {
    "extremamente-fraco": "Extremamente Fraco", fraco: "Fraco", mediano: "Mediano", razoavel: "Razoável", bom: "Bom",
    forte: "Forte", poderoso: "Poderoso", mitico: "Mítico", legendario: "Lendário", divino: "Divino",
  },
  en: {
    "extremamente-fraco": "Extremely Weak", fraco: "Weak", mediano: "Average", razoavel: "Fair", bom: "Good",
    forte: "Strong", poderoso: "Powerful", mitico: "Mythic", legendario: "Legendary", divino: "Divine",
  },
  es: {
    "extremamente-fraco": "Extremadamente Débil", fraco: "Débil", mediano: "Medio", razoavel: "Razonable", bom: "Bueno",
    forte: "Fuerte", poderoso: "Poderoso", mitico: "Mítico", legendario: "Legendario", divino: "Divino",
  },
};

/** O nome da faixa (id do jogo, ex.: "razoavel") no idioma, igual ao do jogo. */
export const rotuloFaixa = (id: string | null | undefined, lang: FichaLang): string | null =>
  (id ? (FAIXAS[lang] ?? FAIXAS.pt)[id] ?? null : null);

type StatMap = Partial<Record<string, number>>;

/** O que o jogo passa a `fichaPokemonEmTexto` (mesmos campos e significados). */
export interface FichaGptInput {
  lang: FichaLang;
  /** O nome exibido (apelido, se houver). */
  nome: string;
  especie: string;
  apelido?: string | null;
  dex?: number | string | null;
  tipos?: (string | null | undefined)[];
  shiny?: boolean;
  lendario?: boolean;
  nivel: number;
  potencia?: number | null;
  qualidade?: number | null;
  /** 0 a 100. */
  qualidadePct?: number | null;
  ivs?: StatMap | null;
  bases?: StatMap | null;
  refino?: StatMap | null;
  stats?: StatMap | null;
  nota?: number | null;
  faixa?: string | null;
  poder?: number | null;
  hpCombate?: number | null;
  zmove?: { tipo: string; fisico?: boolean; inicial?: boolean } | null;
  tmAoe?: boolean;
}

export function fichaPokemonEmTexto(f: FichaGptInput): string {
  const L = ROTULOS[f.lang] ?? ROTULOS.pt;
  const potencia = Math.min(5, Math.max(1, Math.round(Number(f.potencia) || 1)));
  const bonusPct = Math.round((BONUS_POTENCIA[potencia - 1] ?? 0) * 100);
  const ivs = f.ivs && typeof f.ivs === "object" ? f.ivs : null;
  const ivTotal = ivs ? STATS.reduce((s, [k]) => s + (Number(ivs[k]) || 0), 0) : null;
  const refino = f.refino && STATS.some(([k]) => Number(f.refino?.[k]) > 0) ? f.refino : null;
  const stats = f.stats && typeof f.stats === "object" ? f.stats : null;
  const partes: string[] = [];

  partes.push(`# ${L.titulo(f.nome)}`, "", L.intro, "");

  partes.push(`## ${L.secPokemon}`, "");
  const dex = f.dex != null && f.dex !== "" ? ` (#${f.dex})` : "";
  const tipos = (f.tipos ?? []).filter(Boolean);
  partes.push(`- ${L.especie}: ${f.especie}${dex}${tipos.length ? ` — ${tipos.join(" / ")}` : ""}`);
  if (f.apelido) partes.push(`- ${L.apelido}: ${f.apelido}`);
  partes.push(`- ${L.shiny}: ${f.shiny ? L.sim : L.nao}`);
  if (f.lendario) partes.push(`- ${L.lendario}: ${L.lendarioSim(MULT_LENDARIO_STATS)}`);
  partes.push(`- ${L.nivel}: ${n(f.nivel)}`);
  partes.push(`- ${L.potencia}: P${potencia} (${L.potenciaBonus(bonusPct)})`);
  if (ehNumero(f.qualidade) && Number(f.qualidade) > 0) {
    const pct = ehNumero(f.qualidadePct) ? ` (${L.qualidadePct(Math.round(Number(f.qualidadePct)))})` : "";
    partes.push(`- ${L.qualidade}: ${d(f.qualidade)}${pct}`);
  }
  if (ivTotal != null) partes.push(`- ${L.ivTotal}: ${n(ivTotal)} ${L.de} ${n(IV_MAX)}`);
  if (ehNumero(f.nota) && !f.lendario) {
    partes.push(`- ${L.nota}: ${d(f.nota)} ${L.de} 10${f.faixa ? ` (${f.faixa})` : ""}`);
  }
  if (Number(f.poder) > 0) partes.push(`- ${L.poder}: ${n(f.poder)}`);
  if (Number(f.hpCombate) > 0) partes.push(`- ${L.hpCombate}: ${n(f.hpCombate)} (${L.hpCombateRegra})`);
  partes.push("");

  partes.push(`## ${L.secStats}`, "");
  const colunas = [L.colStat, L.colBase, ...(refino ? [L.colRefino] : []), ...(ivs ? [L.colIv] : []),
    ...(stats ? [L.colAtual(n(f.nivel))] : [])];
  partes.push(`| ${colunas.map(cel).join(" | ")} |`, `|${colunas.map(() => "---").join("|")}|`);
  const soma = { base: 0, refino: 0, iv: 0, atual: 0 };
  for (const [k, rotulo] of STATS) {
    const base = Number(f.bases?.[k]) || 0;
    const mais = Number(refino?.[k]) || 0;
    soma.base += base;
    soma.refino += mais;
    soma.iv += Number(ivs?.[k]) || 0;
    soma.atual += Number(stats?.[k]) || 0;
    const linha = [rotulo, n(base), ...(refino ? [mais ? `+${n(mais)}` : "0"] : []),
      ...(ivs ? [n(ivs[k])] : []), ...(stats ? [n(stats[k])] : [])];
    partes.push(`| ${linha.map(cel).join(" | ")} |`);
  }
  const total = [L.total, n(soma.base), ...(refino ? [`+${n(soma.refino)}`] : []), ...(ivs ? [n(soma.iv)] : []),
    ...(stats ? [n(soma.atual)] : [])];
  partes.push(`| ${total.map(cel).join(" | ")} |`, "");
  if (!ivs) partes.push(L.semIv, "");

  partes.push(`## ${L.secTm}`, "");
  const zm = f.zmove?.tipo
    ? { tipo: String(f.zmove.tipo).toUpperCase(), fisico: f.zmove.fisico === true, inicial: f.zmove.inicial === true }
    : null;
  if (zm) {
    const campo = zm.fisico ? "atk" : "spAtk";
    const usado = stats && ehNumero(stats[campo]) ? ` (${n(stats[campo])})` : "";
    const ivSpeed = ivs && ehNumero(ivs.speed) ? Number(ivs.speed) : null;
    const speedBase = Number(f.bases?.speed) || 0;
    const cd = ivSpeed == null ? null : {
      s: d(cooldownGolpeComSpeed(TM_ELEMENTAL_CD_MS, speedBase, ivSpeed) / 1000, 2),
      base: n(speedBase),
      iv: n(ivSpeed),
      pct: d(descontoDoSpeedPct(speedBase, ivSpeed), 2),
    };
    partes.push(`- ${L.zmove}: ${L.zmoveTem(zm.tipo)}${zm.inicial ? ` — ${L.zmoveInicial}` : ""}`);
    partes.push(`- ${L.categoria}: ${zm.fisico ? L.catFisico(usado) : L.catEspecial(usado)}; `
      + `${L.catTroca(ZMOVE_TROCA_COOLDOWN_MS / 60_000)}`);
    partes.push(`- ${L.power}: ${L.powerValor(n(powerDoZmove({ inicial: zm.inicial })), n(powerDoZmove({ pvp: true, inicial: zm.inicial })))}`);
    partes.push(`- ${L.stab}: ${L.stabValor(d(STAB_DANO, 2))}`);
    partes.push(`- ${L.cooldown}: ${L.cooldownValor(d(TM_ELEMENTAL_CD_MS / 1000, 2), cd)}`);
    partes.push(`- ${L.area}: ${L.areaValor(LADO_AREA_ZMOVE)}`);
    partes.push(`- ${L.rotacao}`);
  } else {
    partes.push(`- ${L.zmove}: ${L.zmoveNenhum}`);
  }
  partes.push(`- ${L.aoe}: ${f.tmAoe ? L.aoeSim(LADO_AREA_AOE, zm ? LADO_AREA_ZMOVE : null) : L.aoeNao}`, "");
  if (zm) partes.push(L.regraSpeed(SPEED_POTENCIAL_TETO_PCT), "");

  partes.push(`## ${L.secRegra}`, "");
  const regra = L.regra({
    expo: { hp: d(EXPO_QUALIDADE.hp, 2), atk: d(EXPO_QUALIDADE.atk, 2) },
    potencias: BONUS_POTENCIA.map((b, i) => `P${i + 1} ×${d(1 + b, 2)}`).join(" · "),
    shiny: MULT_SHINY_STATS,
    lendario: MULT_LENDARIO_STATS,
  });
  for (const linha of regra) partes.push(`- ${linha}`);
  return partes.join("\n");
}
