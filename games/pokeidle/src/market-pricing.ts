/**
 * "Precificar": quanto vale um Pokémon no Mercado. Porte das regras do pokeidleguide.io (js/precificar):
 *
 * - Shiny: a tabela de preço da staff (em Gemas), linha por linha (`precoShiny`).
 * - Não shiny: as vendas parecidas dos últimos 30 dias (arquivo por espécie do site), com janelas que abrem
 *   passo a passo (nota ±8% e nível ×1,25; depois ±12% e ×1,5…) até juntar 6 vendas, e a faixa P25–P75 com os
 *   preços fora de 1,5×IQR separados (`precoPeloMercado`).
 *
 * Funções puras (sem rede): o HubClient baixa o arquivo e a rota junta tudo.
 */
import { isDict, isNum, msgs, tx, type Dict } from "@tavern/core";

const tm = msgs({
  precoBase: { pt: "preço base", en: "base price", es: "precio base" },
  notaFinal: { pt: "Nota na evolução final", en: "Score at final evolution", es: "Nota en la evolución final" },
  ivDe: { pt: "IV de {stat}", en: "{stat} IV", es: "IV de {stat}" },
  acimaDe: { pt: "{v} (acima de {min})", en: "{v} (above {min})", es: "{v} (por encima de {min})" },
  ivPerfeito: { pt: "IV perfeito ({iv})", en: "Perfect IV ({iv})", es: "IV perfecto ({iv})" },
  meta: { pt: "Pokémon meta", en: "Meta Pokémon", es: "Pokémon meta" },
  marcado: { pt: "marcado por você", en: "marked by you", es: "marcado por ti" },
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  niveisAcima: { pt: "{n} níveis acima de {min}", en: "{n} levels above {min}", es: "{n} niveles por encima de {min}" },
  jaMega: { pt: "já é a mega", en: "already the mega", es: "ya es la mega" },
  aindaEvolui: { pt: "Ainda evolui", en: "Still evolves", es: "Aún evoluciona" },
  estagios: {
    pt: (v: { n: number }) => `${v.n} estágio${v.n === 1 ? "" : "s"} abaixo do final`,
    en: (v: { n: number }) => `${v.n} stage${v.n === 1 ? "" : "s"} below the final`,
    es: (v: { n: number }) => `${v.n} etapa${v.n === 1 ? "" : "s"} por debajo de la final`,
  },
  raro: { pt: "Raro ou top 5 do servidor", en: "Rare or server top 5", es: "Raro o top 5 del servidor" },
  bonusDigitado: { pt: "bônus digitado", en: "bonus entered", es: "bono ingresado" },
});
import { netProceeds } from "./market-fees.ts";
import { _destinos, _temArte, calculadora } from "./pokemon-calc.ts";

// ------------------------------------------------------------------ arquivo de vendas por espécie
export const ARQUIVOS = { pasta: "/data/mercado-precos", dias: 30 };

/** Nome do arquivo da espécie: sem acento, minúsculas, o resto vira hífen ("Mr. Mime" → "mr-mime"). */
export function arquivoDaEspecie(nome: string): string {
  return String(nome ?? "").replace(/^✨\s*/, "").replace(/♀/g, "-f").replace(/♂/g, "-m")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

export type MoedaHub = "ouro" | "gema";
export interface Venda {
  nivel: number | null;
  nota: number | null;
  potencia: number | null;
  iv: number | null;
  qualidade: number | null;
  unit: number;
  moeda: MoedaHub;
  em: number;
}

const numOrNull = (v: unknown): number | null => (isNum(v) ? v : null);

/** Uma linha compacta do arquivo ([nivel, nota, potencia, iv, qualidade, unit, "g"|"o", minuto]) vira uma venda. */
export function vendaDaLinha(row: unknown): Venda | null {
  if (!Array.isArray(row) || row.length < 8 || !isNum(row[5])) return null;
  const [nivel, nota, potencia, iv, qualidade, unit, moeda, minuto] = row;
  return { nivel: numOrNull(nivel), nota: numOrNull(nota), potencia: numOrNull(potencia), iv: numOrNull(iv),
    qualidade: numOrNull(qualidade), unit: unit as number, moeda: moeda === "g" ? "gema" : "ouro", em: (Number(minuto) || 0) * 60_000 };
}

/** O arquivo da espécie → as vendas (mais recentes primeiro, como o site entrega). */
export function vendasDoArquivo(data: unknown): { especie: string | null; ate: number | null; vendas: Venda[] } {
  if (!isDict(data) || !Array.isArray(data.vendas)) return { especie: null, ate: null, vendas: [] };
  const vendas = (data.vendas as unknown[]).flatMap((r) => vendaDaLinha(r) ?? []);
  const ate = numOrNull(data.ate) ?? (vendas.length ? Math.max(...vendas.map((v) => v.em)) : null);
  return { especie: typeof data.especie === "string" ? data.especie : null, ate, vendas };
}

// ------------------------------------------------------------------ faixa de preço e comparáveis
export const COMPARAVEIS = {
  janelasNota: [0.08, 0.12, 0.18, 0.3],
  janelasCarac: [0.08, 0.15, 0.25, 0.4],
  janelasNivel: [1.25, 1.5, 2, 3],
  folgaNivel: 50, // perto do nível 1, ×1,25 quase não abre: a janela tem pelo menos ±50 níveis
  minAmostra: 6,
  minFaixa: 2,
} as const;
export const MOEDAS_HUB: MoedaHub[] = ["ouro", "gema"];

/** Quantil `q` de uma lista já ordenada, com interpolação linear entre os vizinhos. */
export function quantil(ordenados: number[], q: number): number | null {
  const n = ordenados.length;
  if (!n) return null;
  if (n === 1) return ordenados[0];
  const pos = q * (n - 1);
  const base = Math.floor(pos);
  const resto = pos - base;
  return base + 1 < n ? ordenados[base] + resto * (ordenados[base + 1] - ordenados[base]) : ordenados[base];
}

export interface Faixa {
  n: number;
  nOutliers?: number;
  faixa?: [number, number];
  mediana?: number | null;
  media?: number | null;
  min?: number | null;
  max?: number | null;
  outliers?: { unit: number; nota: number | null; nivel: number | null; potencia: number | null; em: number | null }[];
}

/**
 * Faixa P25–P75; os preços além de 1,5×IQR saem da média e da mediana e aparecem à parte. Com menos de 5 vendas
 * não dá para dizer o que é absurdo: a faixa vira o mínimo e o máximo.
 */
export function faixaDePreco(vendas: Pick<Venda, "unit" | "nota" | "nivel" | "potencia" | "em">[]): Faixa {
  const ord = vendas.filter((v) => Number.isFinite(v.unit) && v.unit > 0).sort((a, b) => a.unit - b.unit);
  const n = ord.length;
  if (!n) return { n: 0 };
  const precos = ord.map((v) => v.unit);
  const q1 = quantil(precos, 0.25)!;
  const q3 = quantil(precos, 0.75)!;
  const iqr = q3 - q1;
  const marcar = n >= 5 && iqr > 0;
  const baixa = marcar ? q1 - 1.5 * iqr : -Infinity;
  const alta = marcar ? q3 + 1.5 * iqr : Infinity;
  const limpos = ord.filter((v) => v.unit >= baixa && v.unit <= alta).map((v) => v.unit);
  const outliers = ord.filter((v) => v.unit < baixa || v.unit > alta);
  return {
    n,
    nOutliers: outliers.length,
    faixa: marcar ? [q1, q3] : [precos[0], precos[n - 1]],
    mediana: quantil(limpos, 0.5),
    media: limpos.length ? limpos.reduce((s, x) => s + x, 0) / limpos.length : null,
    min: limpos[0] ?? null,
    max: limpos.at(-1) ?? null,
    outliers: outliers.map((v) => ({ unit: v.unit, nota: v.nota ?? null, nivel: v.nivel ?? null, potencia: v.potencia ?? null, em: v.em ?? null })),
  };
}

/** Faixa de nível de um passo: do nível ÷ fator ao nível × fator, com pelo menos ±50. */
export function faixaDeNivel(nivel: number, fator: number): [number, number] {
  return [Math.max(1, Math.round(Math.min(nivel / fator, nivel - COMPARAVEIS.folgaNivel))),
    Math.round(Math.max(nivel * fator, nivel + COMPARAVEIS.folgaNivel))];
}

const noNivel = (v: Venda, f: [number, number] | null) => f == null || (v.nivel != null && v.nivel >= f[0] && v.nivel <= f[1]);
const medianaSimples = (xs: (number | null)[]) => {
  const s = xs.filter((x): x is number => x != null).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : null;
};

export interface Alvo {
  nota?: number | null;
  nivel?: number | null;
  potencia?: number | null;
  qualidade?: number | null;
  iv?: number | null;
}
type Passo = { i: number; faixaNivel: [number, number] | null };

/**
 * Tenta, nesta ordem, até achar 2 parecidas: nota e nível; sem a nota, potência, qualidade, IV total e nível; só o
 * nível; a espécie inteira. Devolve a faixa por moeda e as parecidas.
 */
export function precoPeloMercado(vendas: Venda[], { nota = null, nivel = null, potencia = null, qualidade = null, iv = null }: Alvo = {}) {
  const temNivel = nivel != null && Number.isFinite(nivel) && nivel > 0;
  const passos: Passo[] = COMPARAVEIS.janelasNivel.map((fator, i) => ({ i, faixaNivel: temNivel ? faixaDeNivel(nivel!, fator) : null }));
  const tentativas: [string, (v: Venda, p: Passo) => boolean][] = [];
  if (nota != null && Number.isFinite(nota) && nota > 0) {
    tentativas.push(["nota", (v, p) => v.nota != null && Math.abs(v.nota - nota) <= nota * COMPARAVEIS.janelasNota[p.i] && noNivel(v, p.faixaNivel)]);
  } else if (potencia != null || qualidade != null || iv != null) {
    tentativas.push(["caracteristicas", (v, p) => {
      const w = COMPARAVEIS.janelasCarac[p.i];
      return (potencia == null || v.potencia === potencia)
        && (qualidade == null || v.qualidade == null || Math.abs(v.qualidade - qualidade) <= Math.max(0.3, qualidade * w))
        && (iv == null || v.iv == null || Math.abs(v.iv - iv) <= Math.max(8, 192 * w))
        && noNivel(v, p.faixaNivel);
    }]);
  }
  if (temNivel) tentativas.push(["nivel", (v, p) => noNivel(v, p.faixaNivel)]);

  let escolha: { modo: string; sel: Venda[]; passo: Passo } | null = null;
  for (const [modo, cabe] of tentativas) {
    let ultimo: { sel: Venda[]; passo: Passo } | null = null;
    for (const passo of passos) {
      ultimo = { sel: vendas.filter((v) => cabe(v, passo)), passo };
      if (ultimo.sel.length >= COMPARAVEIS.minAmostra) break;
    }
    if (ultimo && ultimo.sel.length >= COMPARAVEIS.minFaixa) {
      escolha = { modo, ...ultimo };
      break;
    }
  }
  const comparaveis = escolha?.sel ?? vendas;
  const janelas: Record<string, readonly number[]> = { nota: COMPARAVEIS.janelasNota, caracteristicas: COMPARAVEIS.janelasCarac };
  return {
    modo: escolha?.modo ?? "especie",
    janela: escolha && janelas[escolha.modo] ? janelas[escolha.modo][escolha.passo.i] : null,
    faixaNivel: escolha?.passo.faixaNivel ?? null,
    vendasEspecie: vendas.length,
    comparaveis,
    notaMedianaEspecie: medianaSimples(vendas.map((v) => v.nota)),
    moeda: Object.fromEntries(MOEDAS_HUB.map((m) => [m, faixaDePreco(comparaveis.filter((v) => v.moeda === m))])) as Record<MoedaHub, Faixa>,
  };
}

// ------------------------------------------------------------------ tabela dos Shiny (em Gemas)
export const TABELA_SHINY = {
  base: 2000,
  nef: [{ ate: 5500, gemas: 3000 }, { ate: 6000, gemas: 4000 }, { ate: 6500, gemas: 8000 }, { ate: 7200, gemas: 13000 }],
  nefTopo: { desde: 7200, gemas: 20000, aCada: 100, mais: 2000 },
  ivs: [
    { stats: ["atk", "spAtk"], acimaDe: 28, gemas: 5000 },
    { stats: ["hp", "def", "spDef"], acimaDe: 28, gemas: 3000 },
    { stats: ["speed"], acimaDe: 30, gemas: 2000 },
  ],
  ivPerfeito: { iv: 32, gemas: 3000 },
  meta: 5000,
  nivel: { acimaDe: 1000, gemasPorNivel: 3 },
  mega: 4000,
  estagioAbaixoDoFinal: -1000,
  flutuacao: { nef: 5000, ivs: 3000, mega: 1000 },
} as const;
export const NOME_DO_STAT: Record<string, string> = { hp: "HP", atk: "Atk", def: "Def", spAtk: "Sp.Atk", spDef: "Sp.Def", speed: "Speed" };

/** A soma da NEF (nota na evolução final × 1000) pela tabela. */
export function gemasDaNef(nef: number): number {
  const t = TABELA_SHINY;
  if (nef >= t.nefTopo.desde) return t.nefTopo.gemas + Math.floor((nef - t.nefTopo.desde) / t.nefTopo.aCada) * t.nefTopo.mais;
  return t.nef.find((f) => nef < f.ate)?.gemas ?? t.nefTopo.gemas;
}

export interface ShinyIn {
  nef?: number | null;
  ivs?: Record<string, number> | null;
  nivel?: number;
  mega?: boolean;
  estagiosAbaixo?: number;
  meta?: boolean;
  raro?: number;
}

/** Preço sugerido de um Shiny, linha por linha, com a faixa pela maior flutuação que vale. */
export function precoShiny({ nef = null, ivs = null, nivel = 0, mega = false, estagiosAbaixo = 0, meta = false, raro = 0 }: ShinyIn) {
  const t = TABELA_SHINY;
  const linhas: { rotulo: string; detalhe: string; gemas: number }[] = [{ rotulo: "Shiny", detalhe: tx(tm.precoBase), gemas: t.base }];
  const flut: number[] = [];
  if (nef != null && Number.isFinite(nef)) {
    linhas.push({ rotulo: tx(tm.notaFinal), detalhe: `NEF ${Math.round(nef)}`, gemas: gemasDaNef(nef) });
    flut.push(t.flutuacao.nef);
  }
  if (ivs) {
    let algum = false;
    for (const regra of t.ivs) {
      for (const s of regra.stats) {
        if (Number(ivs[s]) > regra.acimaDe) {
          linhas.push({ rotulo: tx(tm.ivDe, { stat: NOME_DO_STAT[s] }), detalhe: tx(tm.acimaDe, { v: ivs[s], min: regra.acimaDe }), gemas: regra.gemas });
          algum = true;
        }
      }
    }
    const perfeitos = Object.keys(NOME_DO_STAT).filter((s) => Number(ivs[s]) >= t.ivPerfeito.iv);
    if (perfeitos.length) {
      linhas.push({ rotulo: tx(tm.ivPerfeito, { iv: t.ivPerfeito.iv }), detalhe: perfeitos.map((s) => NOME_DO_STAT[s]).join(", "), gemas: perfeitos.length * t.ivPerfeito.gemas });
    }
    if (algum) flut.push(t.flutuacao.ivs);
  }
  if (meta) linhas.push({ rotulo: tx(tm.meta), detalhe: tx(tm.marcado), gemas: t.meta });
  if (nivel > t.nivel.acimaDe) {
    linhas.push({ rotulo: tx(tm.nivel), detalhe: tx(tm.niveisAcima, { n: nivel - t.nivel.acimaDe, min: t.nivel.acimaDe }), gemas: (nivel - t.nivel.acimaDe) * t.nivel.gemasPorNivel });
  }
  if (mega) {
    linhas.push({ rotulo: "Mega", detalhe: tx(tm.jaMega), gemas: t.mega });
    flut.push(t.flutuacao.mega);
  }
  if (estagiosAbaixo > 0) {
    linhas.push({ rotulo: tx(tm.aindaEvolui), detalhe: tx(tm.estagios, { n: estagiosAbaixo }), gemas: estagiosAbaixo * t.estagioAbaixoDoFinal });
  }
  if (raro > 0) linhas.push({ rotulo: tx(tm.raro), detalhe: tx(tm.bonusDigitado), gemas: Math.round(raro) });
  const total = linhas.reduce((s, l) => s + l.gemas, 0);
  const flutuacao = flut.length ? Math.max(...flut) : 0;
  return { linhas, total, flutuacao, faixa: { min: Math.max(0, total - flutuacao), max: total + flutuacao } };
}

// ------------------------------------------------------------------ evolução final
/** Os últimos estágios a partir da espécie, com quantas evoluções faltam até cada um (ramificadas inclusive). */
export function finaisComPassos(esp: Dict, buscar: (id: number) => Dict | null | undefined): { especie: Dict; passos: number }[] {
  const out: { especie: Dict; passos: number }[] = [];
  const visitar = (e: Dict, passos: number, vistos: ReadonlySet<number>) => {
    const proximos = _destinos(e, buscar).filter((d) => _temArte(d.especie) && !vistos.has(d.pokeId));
    if (!proximos.length) {
      out.push({ especie: e, passos });
      return;
    }
    for (const d of proximos) visitar(d.especie, passos + 1, new Set([...vistos, d.pokeId]));
  };
  visitar(esp, 0, new Set([esp.pokeId]));
  return out;
}

export const ehMega = (esp: Dict | null | undefined) => esp?.megaDeDex != null || /^Mega /.test(String(esp?.name ?? ""));

// ------------------------------------------------------------------ cotação completa (a rota só junta)
export const ATRASO_MS = 2 * 86_400_000; // a lista sai uma vez por dia: dois dias sem venda nova é atualização que não veio
export const COMPARAVEIS_MAX = 40;

export interface QuoteIn {
  shiny?: boolean;
  level?: number | null;
  potencia?: number | null;
  quality?: number | null;
  ivs?: Record<string, number> | null;
  iv?: number | null;
  nota?: number | null;
  /** nota na evolução final: 7,5 ou 7500 */
  nef?: number | null;
  meta?: boolean;
  raro?: number;
}

type SpeciesLike = ReadonlyMap<number, Dict>;

/** A nota de agora e a melhor nota entre as evoluções finais (NEF × 1000), com quantos estágios faltam. */
export function potencial(esp: Dict, species: SpeciesLike, pk: Dict) {
  const buscar = (id: number) => species.get(id) ?? null;
  const notaDe = (alvo: Dict): number | null => {
    try {
      const c = calculadora({ ...pk, speciesId: alvo.pokeId }, alvo, species);
      return c && typeof c.nota === "number" ? c.nota : null;
    } catch {
      return null;
    }
  };
  const mega = ehMega(esp);
  const finais = mega ? [{ especie: esp, passos: 0 }] : finaisComPassos(esp, buscar);
  const opcoes = finais.map(({ especie, passos }) => ({ nome: String(especie.name ?? ""), passos, nota: notaDe(especie) }));
  const melhor = opcoes.filter((o) => o.nota != null).sort((a, b) => b.nota! - a.nota! || a.passos - b.passos)[0] ?? null;
  return {
    notaAtual: notaDe(esp),
    notaFinal: melhor?.nota ?? null,
    nef: melhor ? Math.round(melhor.nota! * 1000) : null,
    forma: melhor?.nome ?? null,
    estagiosAbaixo: melhor?.passos ?? finais[0]?.passos ?? 0,
    mega,
    opcoes,
  };
}

/** A NEF digitada na escala da tabela: 7,5 → 7500 (quem digita 7500 já está na escala). */
export const nefNaEscala = (v: number | null | undefined) => (v == null || !(v > 0) ? null : v <= 10 ? Math.round(v * 1000) : Math.round(v));

export function priceQuote(b: QuoteIn, esp: Dict | null, species: SpeciesLike, file: unknown, nowMs: number) {
  const ivs = b.ivs && Object.keys(b.ivs).length === 6 ? b.ivs : null;
  const ivTotal = ivs ? Object.values(ivs).reduce((s, x) => s + Number(x || 0), 0) : (b.iv ?? null);
  const pk = { ivs, quality: b.quality ?? 1, potencia: b.potencia ?? 1, shiny: !!b.shiny, level: b.level ?? 1 };
  const pot = esp && ivs ? potencial(esp, species, pk) : null;
  if (b.shiny) {
    const nefTyped = nefNaEscala(b.nef);
    const nef = nefTyped ?? pot?.nef ?? null;
    const preco = precoShiny({ nef, ivs, nivel: b.level ?? 0, mega: pot?.mega ?? ehMega(esp), estagiosAbaixo: pot?.estagiosAbaixo ?? 0,
      meta: !!b.meta, raro: b.raro ?? 0 });
    return { kind: "shiny" as const, potencial: pot, nef, nefSource: nefTyped != null ? "digitada" : nef != null ? "calculada" : null,
      shiny: { ...preco, net: netProceeds(preco.total, "orb", "pokemon"), netMin: netProceeds(preco.faixa.min, "orb", "pokemon"),
        netMax: netProceeds(preco.faixa.max, "orb", "pokemon") } };
  }
  const nota = b.nota ?? pot?.notaAtual ?? null;
  const { ate, vendas } = vendasDoArquivo(file);
  const r = precoPeloMercado(vendas, { nota, nivel: b.level ?? null, potencia: b.potencia ?? null, qualidade: b.quality ?? null, iv: ivTotal });
  const net = (m: MoedaHub) => {
    const f = r.moeda[m];
    return f.mediana != null ? netProceeds(f.mediana, m === "gema" ? "orb" : "gold", "pokemon") : null;
  };
  return {
    kind: "market" as const, potencial: pot, nota, notaSource: b.nota != null ? "digitada" : nota != null ? "calculada" : null,
    hasFile: file != null, ate, stale: ate != null && nowMs - ate > ATRASO_MS, dias: ARQUIVOS.dias,
    market: { ...r, comparaveis: r.comparaveis.slice(0, COMPARAVEIS_MAX), nComparaveis: r.comparaveis.length,
      net: { ouro: net("ouro"), gema: net("gema") } },
  };
}
