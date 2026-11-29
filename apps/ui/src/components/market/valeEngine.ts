/**
 * Motor do "Vale a pena?" — porte fiel de js/comprar/trilha.js do pokeidleguide.io.
 *
 * O XP/h de cada nível sai do MESMO simulador de hunts do Mapa (public/hunt-worker.js, que carrega o motor do site):
 * em cada degrau de nível o Pokémon enfrenta todas as hunts liberadas pelo treinador e fica a de maior XP/h.
 * Entre dois degraus o XP/h anda em linha reta, e o tempo sai da curva cúbica de XP do jogo. A comparação é com o
 * Pokémon de agora CONGELADO no nível de hoje. Base do site: sem AoE, TM, bike, casa e bônus; com poção.
 */
import type { PokemonSheet } from "@/lib/actions";
import type { HuntLine } from "@/lib/huntAdvisor";
import { msgs, tr } from "@/lib/i18n";

const m = msgs({
  regride: { pt: "Não vale: você regride", en: "Not worth it: you go backwards", es: "No vale: retrocedes" },
  naoVale: { pt: "Não vale a compra", en: "Not worth buying", es: "No vale la compra" },
  pouco: { pt: "Muda pouco", en: "Barely changes", es: "Cambia poco" },
  vale: { pt: "Vale a compra!", en: "Worth buying!", es: "¡Vale la compra!" },
  valeMuito: { pt: "Vale muito!", en: "Totally worth it!", es: "¡Vale mucho!" },
  troque: { pt: "Vale muito! Troque agora", en: "Totally worth it! Swap now", es: "¡Vale mucho! Cámbialo ya" },
  falha: { pt: "Falha no cálculo", en: "Calculation failed", es: "Falló el cálculo" },
  semSimulador: {
    pt: "Não consegui carregar o simulador de hunts (pokeidleguide.io).",
    en: "Couldn't load the hunt simulator (pokeidleguide.io).",
    es: "No pude cargar el simulador de hunts (pokeidleguide.io).",
  },
  seu: { pt: "Seu Pokémon", en: "Your Pokémon", es: "Tu Pokémon" },
  candidato: { pt: "Candidato no nível {n}", en: "Candidate at level {n}", es: "Candidato en el nivel {n}" },
});

export const CRESCIMENTO = 1.08; // cada degrau 8% acima do anterior
/** Teto de degraus: o simulador do painel roda todas as hunts a cada degrau (o do site só as liberadas), então em
 * trilhas longas o passo cresce um pouco além de 8% para não passar de ~40 simulações. */
export const MAX_DEGRAUS = 40;
export const TETO_TEORICO = 3; // sem o teto do Mercado, o 10 fica no triplo do XP/h de agora

/** XP acumulado para chegar ao nível L (shared/boost-atrasados.mjs do jogo). */
export const xpTotalDoNivel = (L: number) => (L <= 1 ? 0 : Math.round((50 / 3) * (L ** 3 - 6 * L ** 2 + 17 * L - 12)));

/** Os níveis em que a simulação roda: de `de` a `ate`, com os dois nas pontas. */
export function degraus(de: number, ate: number): number[] {
  const ini = Math.max(1, Math.floor(de || 1));
  const fim = Math.max(ini, Math.floor(ate || ini));
  const out: number[] = [];
  const passos = (g: number) => {
    let c = 1;
    for (let n = ini; n < fim; n = Math.max(n + 1, Math.round(n * g))) c++;
    return c;
  };
  let g = CRESCIMENTO;
  while (passos(g) > MAX_DEGRAUS && g < 4) g += 0.02;
  for (let n = ini; n < fim; n = Math.max(n + 1, Math.round(n * g))) out.push(n);
  out.push(fim);
  return out;
}

export interface Melhor {
  xpH: number;
  hunt: { slug: string; nome: string; regiao: string | null; nivel: number } | null;
  mortesH: number | null;
}
/** A melhor hunt de um nível: a liberada e viável de maior XP/h do Pokémon. */
export function melhorDoNivel(linhas: HuntLine[]): Melhor {
  let best: HuntLine | null = null;
  for (const l of linhas) if (l.liberada && !l.inviavel && l.xpPokemonH > 0 && (!best || l.xpPokemonH > best.xpPokemonH)) best = l;
  return best ? { xpH: best.xpPokemonH, mortesH: best.mortesH, hunt: { slug: best.slug, nome: best.nome, regiao: best.regiao, nivel: best.nivel } } : { xpH: 0, hunt: null, mortesH: null };
}

export interface Ponto extends Melhor {
  nivel: number;
  xpTrecho: number;
  horasTrecho: number;
  horasAte: number;
}

/** A trilha inteira: XP/h em cada degrau e as horas de cada trecho (XP do trecho ÷ XP/h médio do trecho). */
export async function trilhaDe(simular: (nivel: number) => Promise<HuntLine[]>, de: number, ate: number, aoProgredir?: (f: number, nivel: number) => void): Promise<Ponto[]> {
  const niveis = degraus(de, ate);
  const pontos: Ponto[] = [];
  for (let i = 0; i < niveis.length; i++) {
    pontos.push({ nivel: niveis[i], ...melhorDoNivel(await simular(niveis[i])), xpTrecho: 0, horasTrecho: 0, horasAte: 0 });
    aoProgredir?.((i + 1) / niveis.length, niveis[i]);
  }
  let horas = 0;
  for (let i = 1; i < pontos.length; i++) {
    const a = pontos[i - 1];
    const b = pontos[i];
    const xp = xpTotalDoNivel(b.nivel) - xpTotalDoNivel(a.nivel);
    const media = (a.xpH + b.xpH) / 2;
    const h = media > 0 ? xp / media : Infinity;
    horas += h;
    b.xpTrecho = xp;
    b.horasTrecho = h;
    b.horasAte = horas;
  }
  return pontos;
}

export interface Etapa {
  hunt: Melhor["hunt"];
  de: number;
  ate: number;
  horas: number;
}
/** Trechos seguidos na mesma hunt viram uma linha só. */
export function etapas(trilha: Ponto[]): Etapa[] {
  const out: Etapa[] = [];
  for (let i = 1; i < trilha.length; i++) {
    const ini = trilha[i - 1];
    const fim = trilha[i];
    const e = out.at(-1);
    if (e && e.hunt?.slug === (ini.hunt?.slug ?? null)) {
      e.ate = fim.nivel;
      e.horas += fim.horasTrecho;
    } else out.push({ hunt: ini.hunt, de: ini.nivel, ate: fim.nivel, horas: fim.horasTrecho });
  }
  return out;
}

export interface Comparacao {
  potencial: number;
  empate: { nivel: number; horas: number } | null;
  xpPerdido: number | null;
  ganhoH: number;
  horasRetorno: number;
  horasAteNivelAtual: number;
}
/** O candidato contra o Pokémon de agora (congelado em `xpAtual`): empate, XP perdido até lá, potencial e retorno. */
export function comparar(trilha: Ponto[], xpAtual: number): Comparacao {
  const ultimo = trilha[trilha.length - 1];
  const potencial = xpAtual > 0 ? ultimo.xpH / xpAtual : ultimo.xpH > 0 ? Infinity : 1;
  let empate: Comparacao["empate"] = null;
  let perdido = 0;
  if (trilha[0].xpH >= xpAtual) empate = { nivel: trilha[0].nivel, horas: 0 };
  else {
    for (let i = 1; i < trilha.length && !empate; i++) {
      const a = trilha[i - 1];
      const b = trilha[i];
      if (b.xpH >= xpAtual) {
        const f = b.xpH > a.xpH ? (xpAtual - a.xpH) / (b.xpH - a.xpH) : 1;
        perdido += (xpAtual - (a.xpH + xpAtual) / 2) * f * b.horasTrecho;
        empate = { nivel: a.nivel + f * (b.nivel - a.nivel), horas: a.horasAte + f * b.horasTrecho };
      } else perdido += (xpAtual - (a.xpH + b.xpH) / 2) * b.horasTrecho;
    }
  }
  const ganhoH = ultimo.xpH - xpAtual;
  const horasRetorno = !empate ? Infinity : ganhoH > 0 ? perdido / ganhoH : perdido > 0 ? Infinity : 0;
  return { potencial, empate, xpPerdido: empate ? perdido : null, ganhoH, horasRetorno, horasAteNivelAtual: ultimo.horasAte };
}

/**
 * Nota de 0 a 10. 5 = igual ao de agora no mesmo nível; 0 = metade do XP/h ou menos; 10 = o teto da escala.
 * Quem rende mais no fim mas demora a se pagar perde até 3 pontos (1 por semana além do 1º dia), sem cair abaixo de 3.
 */
export function nota({ potencial, teto = null, horasRetorno = 0 }: { potencial: number; teto?: number | null; horasRetorno?: number }): number {
  const t = teto == null ? TETO_TEORICO : Math.max(teto, potencial, 1.05);
  let n: number;
  if (!(potencial > 1)) n = Math.max(0, (5 * (potencial - 0.5)) / 0.5);
  else {
    n = 5 + 5 * Math.min(1, (potencial - 1) / (t - 1));
    const dias = horasRetorno / 24;
    const desconto = Number.isFinite(dias) ? Math.min(3, Math.max(0, (dias - 1) / 7)) : 3;
    n = Math.max(3, n - desconto);
  }
  return Math.round(n * 10) / 10;
}

export function mensagem(n: number): string {
  if (n < 2.5) return tr(m.regride);
  if (n < 4.5) return tr(m.naoVale);
  if (n < 5.5) return tr(m.pouco);
  if (n < 7.5) return tr(m.vale);
  if (n < 9.5) return tr(m.valeMuito);
  return tr(m.troque);
}

// ------------------------------------------------------------------ simulador (o worker do Mapa)
type Sheetish = Pick<PokemonSheet, "speciesId" | "level" | "shiny" | "quality" | "potencia" | "stats" | "ivs"> & { refino?: Record<string, number>; nome?: string | null; tmAoe?: boolean };
const OPCOES = { comPocao: true, aoe: false, tipoDoDia: "", escudo: false };

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { ok: (l: HuntLine[]) => void; fail: (e: Error) => void }>();
const cache = new Map<string, HuntLine[]>();

function failAll(msg: string) {
  for (const w of waiting.values()) w.fail(new Error(msg));
  waiting.clear();
  worker?.terminate();
  worker = null;
}

/** As linhas do ranking de hunts de um Pokémon num nível (stats já nesse nível). */
export function simular(sheet: Sheetish, nivelTreinador: number): Promise<HuntLine[]> {
  const key = JSON.stringify([sheet.speciesId, sheet.level, sheet.stats, nivelTreinador, sheet.shiny]);
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  if (!worker) {
    worker = new Worker(`${import.meta.env.BASE_URL}hunt-worker.js`, { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; dados?: { linhas: HuntLine[] }; erro?: string }>) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.ok && e.data.dados) w.ok(e.data.dados.linhas);
      else w.fail(new Error(e.data.erro ?? tr(m.falha)));
    };
    worker.onerror = () => failAll(tr(m.semSimulador));
  }
  const id = ++seq;
  return new Promise<HuntLine[]>((ok, fail) => {
    waiting.set(id, { ok, fail });
    worker!.postMessage({ id, entrada: { sheet: { tmAoe: false, refino: {}, ...sheet }, nivelTreinador, opcoes: OPCOES } });
  }).then((l) => {
    cache.set(key, l);
    if (cache.size > 400) cache.delete(cache.keys().next().value as string);
    return l;
  });
}

/** O mesmo Pokémon em outro nível: os stats crescem em linha reta com o nível (a fórmula é proporcional a nível/100). */
export function noNivel<T extends Sheetish>(s: T, nivel: number): T {
  const f = nivel / Math.max(1, s.level);
  return { ...s, level: nivel, stats: Object.fromEntries(Object.entries(s.stats).map(([k, v]) => [k, Math.round(Number(v) * f)])) };
}

export interface Analise {
  atual: Melhor & { nivel: number };
  trilha: Ponto[];
  etapas: Etapa[];
  comparacao: Comparacao;
  nota: number;
  mensagem: string;
  /** o candidato já está acima do nível de hoje: compara nos dois níveis de agora */
  acima: boolean;
}

/** A análise completa: o de agora no nível de hoje e a trilha do candidato subindo até esse nível. */
export async function analisar(atual: Sheetish, candidato: Sheetish, nivelTreinador: number, progresso?: (f: number, fase: string) => void): Promise<Analise> {
  progresso?.(0, tr(m.seu));
  const a = melhorDoNivel(await simular(atual, nivelTreinador));
  const de = candidato.level;
  const ate = Math.max(de, atual.level);
  const trilha = await trilhaDe((n) => simular(noNivel(candidato, n), nivelTreinador), de, ate, (f, n) => progresso?.(f, tr(m.candidato, { n })));
  const comparacao = comparar(trilha, a.xpH);
  const n = nota({ potencial: comparacao.potencial, horasRetorno: comparacao.horasRetorno });
  return { atual: { ...a, nivel: atual.level }, trilha, etapas: etapas(trilha), comparacao, nota: n, mensagem: mensagem(n), acima: de > atual.level };
}
