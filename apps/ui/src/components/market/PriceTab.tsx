import { Info, Tags } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Check2 } from "@/components/SettingsView";
import { type HubSale, type Moeda, type MoedaHub, type PriceInput, type PriceQuote, type PriceRange, marketApi } from "@/lib/market";
import { fmtInt } from "@/lib/utils";
import { useMarketNav } from "./nav";
import { AbbrTip, Count, ErrorBox, Loading, Money, SectionHead, type SortDir, SortTh, errMsg, fmtDec, fmtWhen, parseNum, useAsync } from "./shared";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

const M = msgs({
  emGemas: { pt: "Em Gemas", en: "In gems", es: "En gemas" },
  emGold: { pt: "Em Gold", en: "In gold", es: "En oro" },
  nenhumaVenda: { pt: "Nenhuma venda parecida nesta moeda.", en: "No similar sales in this currency.", es: "Ninguna venta parecida en esta moneda." },
  venda: { pt: "venda", en: "sale", es: "venta" },
  vendas: { pt: "vendas", en: "sales", es: "ventas" },
  foraCurva: { pt: " · {n} fora da curva", en: " · {n} outliers", es: " · {n} atípicas" },
  sugeridoMediana: { pt: "Preço sugerido (mediana)", en: "Suggested price (median)", es: "Precio sugerido (mediana)" },
  faixaMeio: { pt: "Faixa do meio (P25–P75)", en: "Middle range (P25–P75)", es: "Rango medio (P25–P75)" },
  menorMaior: { pt: "Do menor ao maior", en: "From lowest to highest", es: "Del menor al mayor" },
  recebeMediana: { pt: "Você recebe (mediana)", en: "You get (median)", es: "Recibes (mediana)" },
  mediaSem: { pt: "Média (sem os absurdos)", en: "Average (no outliers)", es: "Promedio (sin los absurdos)" },
  minMax: { pt: "Mín. – máx.", en: "Min – max", es: "Mín. – máx." },
  vendasParecidas: { pt: "Vendas parecidas", en: "Similar sales", es: "Ventas parecidas" },
  maisRecentes: { pt: "As {n} mais recentes de {total}.", en: "The {n} most recent of {total}.", es: "Las {n} más recientes de {total}." },
  vendasUsadas: { pt: "{n} vendas usadas na conta.", en: "{n} sales used in the calculation.", es: "{n} ventas usadas en el cálculo." },
  quando: { pt: "Quando", en: "When", es: "Cuándo" },
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  nota: { pt: "Nota", en: "Score", es: "Nota" },
  preco: { pt: "Preço", en: "Price", es: "Precio" },
  precoSugerido: { pt: "Preço sugerido", en: "Suggested price", es: "Precio sugerido" },
  faixa: { pt: "faixa", en: "range", es: "rango" },
  recebeComissao: { pt: "Você recebe (após a comissão)", en: "You get (after the fee)", es: "Recibes (después de la comisión)" },
  porFaixa: { pt: "13% / 10% / 7,5% por faixa", en: "13% / 10% / 7.5% per bracket", es: "13% / 10% / 7,5% por tramo" },
  nefTitle: { pt: "Nota na evolução final (NEF)", en: "Final evolution score (NEF)", es: "Nota en la evolución final (NEF)" },
  digitada: { pt: "digitada por você", en: "entered by you", es: "ingresada por ti" },
  calculada: { pt: "calculada{forma}", en: "calculated{forma}", es: "calculada{forma}" },
  informeNef: { pt: "informe os IVs ou digite a NEF", en: "enter the IVs or type the NEF", es: "ingresa los IVs o escribe la NEF" },
  contaTitle: { pt: "A conta, linha por linha", en: "The math, line by line", es: "La cuenta, línea por línea" },
  contaHint: { pt: "Tabela de preço dos Shiny da staff (em Gemas).", en: "Staff shiny price table (in gems).", es: "Tabla de precios de shiny del staff (en gemas)." },
  total: { pt: "Total", en: "Total", es: "Total" },
  flutuacao: {
    pt: "A faixa usa a maior flutuação que vale para este Pokémon (±{n} Gemas).",
    en: "The range uses the largest fluctuation that applies to this Pokémon (±{n} gems).",
    es: "El rango usa la mayor fluctuación que aplica a este Pokémon (±{n} gemas).",
  },
  stale: {
    pt: "As vendas do site vão só até {d}: a lista sai uma vez por dia e a atualização atrasou.",
    en: "The site's sales only go up to {d}: the list comes out once a day and the update is late.",
    es: "Las ventas del sitio solo llegan hasta {d}: la lista sale una vez al día y la actualización se retrasó.",
  },
  hubErro: { pt: "O pokeidleguide.io não respondeu ({e}).", en: "pokeidleguide.io didn't respond ({e}).", es: "pokeidleguide.io no respondió ({e})." },
  semVendas: {
    pt: "Nenhuma venda de {name} (sem ser Shiny) nos últimos {dias} dias. Sem vendas, não há preço para comparar.",
    en: "No sales of {name} (non-shiny) in the last {dias} days. Without sales, there's no price to compare.",
    es: "Ninguna venta de {name} (no shiny) en los últimos {dias} días. Sin ventas, no hay precio para comparar.",
  },
  janela: { pt: " (janela de ±{n}%)", en: " (±{n}% window)", es: " (ventana de ±{n}%)" },
  niveis: { pt: ", níveis {a} a {b}", en: ", levels {a} to {b}", es: ", niveles {a} a {b}" },
  comparado: {
    pt: "Comparado {modo}{janela}{faixa}: {n} de {total} vendas da espécie nos últimos {dias} dias{mediana}.{nota}",
    en: "Compared {modo}{janela}{faixa}: {n} of {total} species sales in the last {dias} days{mediana}.{nota}",
    es: "Comparado {modo}{janela}{faixa}: {n} de {total} ventas de la especie en los últimos {dias} días{mediana}.{nota}",
  },
  notaMediana: { pt: " (nota mediana da espécie {n})", en: " (species median score {n})", es: " (nota mediana de la especie {n})" },
  notaUsada: { pt: " Nota usada: {n}{src}.", en: " Score used: {n}{src}.", es: " Nota usada: {n}{src}." },
  calcIvs: { pt: " (calculada pelos IVs)", en: " (calculated from IVs)", es: " (calculada por los IVs)" },
  informeNota: { pt: " Informe os IVs ou a nota para comparar pela nota.", en: " Enter the IVs or the score to compare by score.", es: " Ingresa los IVs o la nota para comparar por nota." },
  evolucoes: { pt: "Evoluções finais: {list}", en: "Final evolutions: {list}", es: "Evoluciones finales: {list}" },
  opcao: {
    pt: (v: { nome: string; nota: string; n: number }) => `${v.nome} (nota ${v.nota}, ${v.n} ${v.n === 1 ? "estágio" : "estágios"})`,
    en: (v: { nome: string; nota: string; n: number }) => `${v.nome} (score ${v.nota}, ${v.n} ${v.n === 1 ? "stage" : "stages"})`,
    es: (v: { nome: string; nota: string; n: number }) => `${v.nome} (nota ${v.nota}, ${v.n} ${v.n === 1 ? "etapa" : "etapas"})`,
  },
  oPokemon: { pt: "O Pokémon", en: "The Pokémon", es: "El Pokémon" },
  preenchido: { pt: "Preenchido com o anúncio de {v}.", en: "Filled in from {v}'s listing.", es: "Completado con el anuncio de {v}." },
  escolha: { pt: "Escolha na vitrine (ícone de etiqueta) ou preencha à mão.", en: "Pick from the showcase (tag icon) or fill in by hand.", es: "Elige en el escaparate (ícono de etiqueta) o completa a mano." },
  especie: { pt: "Espécie", en: "Species", es: "Especie" },
  exLarvitar: { pt: "ex.: Larvitar", en: "e.g. Larvitar", es: "ej.: Larvitar" },
  potencia: { pt: "Potência", en: "Potency", es: "Potencia" },
  qualidade: { pt: "Qualidade", en: "Quality", es: "Calidad" },
  qualPh: { pt: "1,20", en: "1.20", es: "1,20" },
  ivs: { pt: "IVs (1 a 32)", en: "IVs (1 to 32)", es: "IVs (1 a 32)" },
  nefOpc: { pt: "Nota na evolução final (opcional)", en: "Final evolution score (optional)", es: "Nota en la evolución final (opcional)" },
  nefHint: { pt: "Vazio = calculada pelos IVs. Aceita 7,5 ou 7500.", en: "Empty = calculated from IVs. Accepts 7,5 or 7500.", es: "Vacío = calculada por los IVs. Acepta 7,5 o 7500." },
  meta: { pt: "Pokémon meta (+5K)", en: "Meta Pokémon (+5K)", es: "Pokémon meta (+5K)" },
  pTip: { pt: "Potência (P1 a P5): bônus percentual em todos os stats.", en: "Potency (P1 to P5): percentage bonus on all stats.", es: "Potencia (P1 a P5): bonificación porcentual en todos los stats." },
  raro: { pt: "Bônus de raro ou top 5 (mil Gemas)", en: "Rare or top 5 bonus (thousand gems)", es: "Bono de raro o top 5 (miles de gemas)" },
  raroHint: { pt: "A tabela não fixa esse valor: digite se for o caso.", en: "The table doesn't set this value: enter it if it applies.", es: "La tabla no fija ese valor: escríbelo si aplica." },
  notaOpc: { pt: "Nota (opcional)", en: "Score (optional)", es: "Nota (opcional)" },
  notaHint: { pt: "Vazio = calculada pelos IVs.", en: "Empty = calculated from IVs.", es: "Vacío = calculada por los IVs." },
  notaPh: { pt: "ex.: 5,432", en: "e.g. 5.432", es: "ej.: 5,432" },
  calculando: { pt: "Calculando…", en: "Calculating…", es: "Calculando…" },
  precificar: { pt: "Precificar", en: "Price it", es: "Tasar" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  buscando: { pt: "Buscando as vendas parecidas…", en: "Looking up similar sales…", es: "Buscando las ventas parecidas…" },
  nv: { pt: " · nv. {n}", en: " · lv. {n}", es: " · nv. {n}" },
  vazioTitle: { pt: "Quanto vale um Pokémon?", en: "What's a Pokémon worth?", es: "¿Cuánto vale un Pokémon?" },
  vazioText: {
    pt: "O Shiny sai pela tabela da staff, em Gemas, com a conta linha por linha. O não Shiny sai pelas vendas parecidas do Mercado nos últimos 30 dias, em Gold e em Gemas (dados do pokeidleguide.io).",
    en: "Shiny ones use the staff table, in gems, with the math line by line. Non-shiny ones use similar Market sales from the last 30 days, in gold and gems (data from pokeidleguide.io).",
    es: "El shiny sale por la tabla del staff, en gemas, con la cuenta línea por línea. El no shiny sale por las ventas parecidas del Mercado en los últimos 30 días, en oro y en gemas (datos de pokeidleguide.io).",
  },
});

const STATS = [
  ["hp", "HP"], ["atk", "Atk"], ["def", "Def"], ["spAtk", "Sp.Atk"], ["spDef", "Sp.Def"], ["speed", "Speed"],
] as const;
const toMoeda = (m: MoedaHub): Moeda => (m === "gema" ? "orb" : "gold");

interface Form {
  name: string;
  shiny: boolean;
  level: string;
  potencia: string;
  quality: string;
  ivs: Record<string, string>;
  nota: string;
  nef: string;
  meta: boolean;
  raro: string;
}
const EMPTY: Form = { name: "", shiny: false, level: "", potencia: "", quality: "", ivs: {}, nota: "", nef: "", meta: false, raro: "" };

function toInput(f: Form): PriceInput | null {
  if (!f.name.trim()) return null;
  const ivs = Object.fromEntries(STATS.map(([k]) => [k, parseNum(f.ivs[k] ?? "")]));
  const full = Object.values(ivs).every((v) => v != null && v >= 1 && v <= 32);
  return {
    name: f.name.trim(), shiny: f.shiny, level: parseNum(f.level), potencia: parseNum(f.potencia), quality: parseNum(f.quality, true),
    ivs: full ? (ivs as Record<string, number>) : null, nota: f.shiny ? null : parseNum(f.nota, true), nef: f.shiny ? parseNum(f.nef, true) : null,
    meta: f.shiny && f.meta, raro: f.shiny ? Math.round((parseNum(f.raro, true) ?? 0) * 1000) : 0,
  };
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="label block text-xs">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-mute">{hint}</span>}
    </label>
  );
}

/** Faixa de preço de uma moeda: P25–P75, mediana, média e quanto se recebe vendendo pela mediana. */
function RangeCard({ m, r, net }: { m: MoedaHub; r: PriceRange; net: number | null }) {
  const t = useT();
  const moeda = toMoeda(m);
  if (!r.n)
    return (
      <div className="card p-4">
        <p className="text-sm font-semibold">{m === "gema" ? t(M.emGemas) : t(M.emGold)}</p>
        <p className="mt-2 text-sm text-mute">{t(M.nenhumaVenda)}</p>
      </div>
    );
  return (
    <div className="card space-y-3 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">{m === "gema" ? t(M.emGemas) : t(M.emGold)}</p>
        <span className="text-xs text-mute">
          <Count n={r.n} one={t(M.venda)} many={t(M.vendas)} />
          {r.nOutliers ? t(M.foraCurva, { n: r.nOutliers }) : ""}
        </span>
      </div>
      <div>
        <p className="text-xs text-mute">{t(M.sugeridoMediana)}</p>
        <Money v={r.mediana != null ? Math.round(r.mediana) : null} moeda={moeda} className="font-display text-2xl font-bold" />
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm">
        <div className="tile px-2.5 py-2">
          <p className="text-[11px] text-mute">{r.n >= 5 ? t(M.faixaMeio) : t(M.menorMaior)}</p>
          <p className="flex flex-wrap items-center gap-1">
            <Money v={r.faixa ? Math.round(r.faixa[0]) : null} moeda={moeda} short />–<Money v={r.faixa ? Math.round(r.faixa[1]) : null} moeda={moeda} short />
          </p>
        </div>
        <div className="tile px-2.5 py-2">
          <p className="text-[11px] text-mute">{t(M.recebeMediana)}</p>
          <Money v={net} moeda={moeda} short className="font-semibold text-success" />
        </div>
        <div className="tile px-2.5 py-2">
          <p className="text-[11px] text-mute">{t(M.mediaSem)}</p>
          <Money v={r.media != null ? Math.round(r.media) : null} moeda={moeda} short />
        </div>
        <div className="tile px-2.5 py-2">
          <p className="text-[11px] text-mute">{t(M.minMax)}</p>
          <p className="flex flex-wrap items-center gap-1">
            <Money v={r.min ?? null} moeda={moeda} short />–<Money v={r.max ?? null} moeda={moeda} short />
          </p>
        </div>
      </div>
    </div>
  );
}

type SaleSort = "em" | "unit" | "nota" | "nivel" | "iv";
function SalesTable({ rows, total }: { rows: HubSale[]; total: number }) {
  const t = useT();
  const [sort, setSort] = useState<SaleSort>("em");
  const [dir, setDir] = useState<SortDir>("desc");
  const onSort = (k: SaleSort) => (k === sort ? setDir(dir === "asc" ? "desc" : "asc") : (setSort(k), setDir("desc")));
  const list = useMemo(() => [...rows].sort((a, b) => ((a[sort] ?? -1) - (b[sort] ?? -1)) * (dir === "asc" ? 1 : -1)), [rows, sort, dir]);
  return (
    <section className="card overflow-hidden">
      <div className="p-4">
        <SectionHead title={t(M.vendasParecidas)} hint={total > rows.length ? t(M.maisRecentes, { n: rows.length, total }) : t(M.vendasUsadas, { n: total })} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-tile/60">
            <tr>
              <SortTh k="em" sort={sort} dir={dir} onSort={onSort}>{t(M.quando)}</SortTh>
              <SortTh k="nivel" sort={sort} dir={dir} onSort={onSort} align="right">{t(M.nivel)}</SortTh>
              <SortTh k="nota" sort={sort} dir={dir} onSort={onSort} align="right">{t(M.nota)}</SortTh>
              <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-mute">
                <AbbrTip label="P" text={t(M.pTip)} />
              </th>
              <SortTh k="iv" sort={sort} dir={dir} onSort={onSort} align="right">IV</SortTh>
              <SortTh k="unit" sort={sort} dir={dir} onSort={onSort} align="right">{t(M.preco)}</SortTh>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((v, i) => (
              <tr key={i} className="hover:bg-tile/50">
                <td className="whitespace-nowrap px-3 py-1.5 text-mute">{fmtWhen(v.em)}</td>
                <td className="tnum px-3 py-1.5 text-right">{v.nivel != null ? fmtInt(v.nivel) : "—"}</td>
                <td className="tnum px-3 py-1.5 text-right">{fmtDec(v.nota, 3)}</td>
                <td className="tnum px-3 py-1.5 text-right">{v.potencia ? `P${v.potencia}` : "—"}</td>
                <td className="tnum px-3 py-1.5 text-right">{v.iv ?? "—"}</td>
                <td className="px-3 py-1.5 text-right"><Money v={v.unit} moeda={toMoeda(v.moeda)} short className="justify-end" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

const MODO: Record<string, StrMsg> = {
  nota: { pt: "pela nota e pelo nível", en: "by score and level", es: "por la nota y el nivel" },
  caracteristicas: { pt: "pela potência, qualidade, IV total e nível", en: "by potency, quality, total IV and level", es: "por la potencia, calidad, IV total y nivel" },
  nivel: { pt: "só pelo nível", en: "by level only", es: "solo por el nivel" },
  especie: { pt: "com todas as vendas da espécie", en: "with all sales of the species", es: "con todas las ventas de la especie" },
};

function Result({ q }: { q: PriceQuote }) {
  const t = useT();
  const pot = q.potencial;
  if (q.kind === "shiny") {
    const s = q.shiny;
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="card px-4 py-3 sm:col-span-1">
            <p className="text-xs text-mute">{t(M.precoSugerido)}</p>
            <Money v={s.total} moeda="orb" className="font-display text-2xl font-bold" />
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-mute">
              {t(M.faixa)} <Money v={s.faixa.min} moeda="orb" short /> – <Money v={s.faixa.max} moeda="orb" short />
            </p>
          </div>
          <div className="card px-4 py-3">
            <p className="text-xs text-mute">{t(M.recebeComissao)}</p>
            <Money v={s.net} moeda="orb" className="font-display text-2xl font-bold text-success" />
            <p className="mt-0.5 text-xs text-mute">{t(M.porFaixa)}</p>
          </div>
          <div className="card px-4 py-3">
            <p className="text-xs text-mute">{t(M.nefTitle)}</p>
            <p className="tnum font-display text-2xl font-bold">{q.nef != null ? fmtInt(q.nef) : "—"}</p>
            <p className="mt-0.5 truncate text-xs text-mute">{q.nefSource === "digitada" ? t(M.digitada) : q.nefSource === "calculada" ? t(M.calculada, { forma: pot?.forma ? ` (${pot.forma})` : "" }) : t(M.informeNef)}</p>
          </div>
        </div>
        <section className="card overflow-hidden">
          <div className="p-4">
            <SectionHead title={t(M.contaTitle)} hint={t(M.contaHint)} />
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-line border-t border-line">
              {s.linhas.map((l) => (
                <tr key={l.rotulo}>
                  <td className="px-4 py-2 font-medium">{l.rotulo}</td>
                  <td className="px-4 py-2 text-mute">{l.detalhe}</td>
                  <td className={`tnum px-4 py-2 text-right font-semibold ${l.gemas < 0 ? "text-danger" : ""}`}>
                    {l.gemas < 0 ? "−" : "+"}
                    {fmtInt(Math.abs(l.gemas))}
                  </td>
                </tr>
              ))}
              <tr className="bg-tile/60">
                <td className="px-4 py-2 font-bold" colSpan={2}>{t(M.total)}</td>
                <td className="px-4 py-2 text-right"><Money v={s.total} moeda="orb" className="justify-end font-bold" /></td>
              </tr>
            </tbody>
          </table>
          {s.flutuacao > 0 && <p className="border-t border-line px-4 py-2 text-xs text-mute">{t(M.flutuacao, { n: fmtInt(s.flutuacao) })}</p>}
        </section>
      </div>
    );
  }
  const m = q.market;
  return (
    <div className="space-y-4">
      {q.stale && q.ate && <p className="rounded-well bg-warning/10 px-3 py-2 text-xs text-warning">{t(M.stale, { d: fmtWhen(q.ate) })}</p>}
      {!q.hasFile ? (
        <p className="card p-6 text-center text-sm text-mute">
          {q.hubError ? t(M.hubErro, { e: q.hubError }) : t(M.semVendas, { name: q.name, dias: q.dias })}
        </p>
      ) : (
        <>
          <p className="flex items-start gap-2 text-sm text-mute">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              {t(M.comparado, {
                modo: MODO[m.modo] ? t(MODO[m.modo]) : "",
                janela: m.janela != null ? t(M.janela, { n: Math.round(m.janela * 100) }) : "",
                faixa: m.faixaNivel ? t(M.niveis, { a: fmtInt(m.faixaNivel[0]), b: fmtInt(m.faixaNivel[1]) }) : "",
                n: fmtInt(m.nComparaveis),
                total: fmtInt(m.vendasEspecie),
                dias: q.dias,
                mediana: m.notaMedianaEspecie != null ? t(M.notaMediana, { n: fmtDec(m.notaMedianaEspecie, 3) }) : "",
                nota: q.nota != null ? t(M.notaUsada, { n: fmtDec(q.nota, 3), src: q.notaSource === "calculada" ? t(M.calcIvs) : "" }) : t(M.informeNota),
              })}
            </span>
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            <RangeCard m="ouro" r={m.moeda.ouro} net={m.net.ouro} />
            <RangeCard m="gema" r={m.moeda.gema} net={m.net.gema} />
          </div>
          {m.comparaveis.length > 0 && <SalesTable rows={m.comparaveis} total={m.nComparaveis} />}
        </>
      )}
      {pot && pot.opcoes.length > 1 && (
        <p className="text-xs text-mute">
          {t(M.evolucoes, { list: pot.opcoes.map((o) => t(M.opcao, { nome: o.nome, nota: fmtDec(o.nota, 3), n: o.passos })).join(" · ") })}
        </p>
      )}
    </div>
  );
}

/** Aba Precificar: quanto vale um Pokémon (Shiny pela tabela da staff; não shiny pelas vendas parecidas). */
export function PriceTab() {
  const tt = useT();
  const nav = useMarketNav();
  const names = useAsync(() => marketApi.pokemonNames(), []);
  const [f, setF] = useState<Form>(EMPTY);
  const [q, setQ] = useState<PriceQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<Form>) => setF((c) => ({ ...c, ...p }));

  // anúncio vindo da vitrine: preenche tudo com a ficha dele
  useEffect(() => {
    const fi = nav.listing?.ficha;
    if (!fi) return;
    const ivs = (fi.ivs ?? {}) as Record<string, number>;
    setF({
      ...EMPTY, name: String(fi.nome ?? "").replace(/^✨\s*/, ""), shiny: !!fi.shiny, level: fi.level ? String(fi.level) : "",
      potencia: fi.potencia ? String(fi.potencia) : "", quality: fi.quality ? String(fi.quality).replace(".", ",") : "",
      ivs: Object.fromEntries(STATS.map(([k]) => [k, ivs[k] != null ? String(ivs[k]) : ""])),
    });
  }, [nav.listing]);

  const input = toInput(f);
  const run = async () => {
    if (!input) return;
    setBusy(true);
    setError(null);
    try {
      setQ(await marketApi.price(input));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const key = JSON.stringify(input);
  useEffect(() => {
    if (!input) return;
    const t = setTimeout(() => void run(), 500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div className="grid gap-4 lg:grid-cols-[21rem_minmax(0,1fr)]">
      <form className="card h-fit space-y-3 p-4" onSubmit={(e) => (e.preventDefault(), void run())}>
        <SectionHead title={tt(M.oPokemon)} hint={nav.listing ? tt(M.preenchido, { v: nav.listing.vendedor }) : tt(M.escolha)} />
        <Field label={tt(M.especie)}>
          <input className="field w-full" list="mkt-price-species" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder={tt(M.exLarvitar)} autoComplete="off" />
          <datalist id="mkt-price-species">
            {(names.data?.names ?? []).map((n) => (
              <option key={n.id} value={n.name} />
            ))}
          </datalist>
        </Field>
        <Check2 checked={f.shiny} onChange={(v) => set({ shiny: v })}>✨ Shiny</Check2>
        <div className="grid grid-cols-3 gap-2">
          <Field label={tt(M.nivel)}>
            <input className="field w-full tnum" inputMode="numeric" value={f.level} onChange={(e) => set({ level: e.target.value.replace(/\D/g, "") })} />
          </Field>
          <Field label={tt(M.potencia)}>
            <select className="field w-full" value={f.potencia} onChange={(e) => set({ potencia: e.target.value })}>
              <option value="">—</option>
              {[1, 2, 3, 4, 5].map((p) => (
                <option key={p} value={p}>P{p}</option>
              ))}
            </select>
          </Field>
          <Field label={tt(M.qualidade)}>
            <input className="field w-full tnum" inputMode="decimal" placeholder={tt(M.qualPh)} value={f.quality} onChange={(e) => set({ quality: e.target.value.replace(/[^\d.,]/g, "") })} />
          </Field>
        </div>
        <div>
          <p className="label mb-1 text-xs">{tt(M.ivs)}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {STATS.map(([k, l]) => (
              <label key={k} className="flex items-center gap-1.5 rounded-well bg-tile px-2 py-1">
                <span className="w-11 text-[11px] text-mute">{l}</span>
                <input className="w-full min-w-0 bg-transparent text-sm tnum outline-none" inputMode="numeric" value={f.ivs[k] ?? ""} onChange={(e) => set({ ivs: { ...f.ivs, [k]: e.target.value.replace(/\D/g, "").slice(0, 2) } })} aria-label={`IV ${l}`} />
              </label>
            ))}
          </div>
        </div>
        {f.shiny ? (
          <>
            <Field label={tt(M.nefOpc)} hint={tt(M.nefHint)}>
              <input className="field w-full tnum" inputMode="decimal" value={f.nef} onChange={(e) => set({ nef: e.target.value.replace(/[^\d.,]/g, "") })} />
            </Field>
            <Check2 checked={f.meta} onChange={(v) => set({ meta: v })}>{tt(M.meta)}</Check2>
            <Field label={tt(M.raro)} hint={tt(M.raroHint)}>
              <input className="field w-full tnum" inputMode="decimal" value={f.raro} onChange={(e) => set({ raro: e.target.value.replace(/[^\d.,]/g, "") })} />
            </Field>
          </>
        ) : (
          <Field label={tt(M.notaOpc)} hint={tt(M.notaHint)}>
            <input className="field w-full tnum" inputMode="decimal" placeholder={tt(M.notaPh)} value={f.nota} onChange={(e) => set({ nota: e.target.value.replace(/[^\d.,]/g, "") })} />
          </Field>
        )}
        <div className="flex gap-2">
          <button className="btn flex-1" data-active="true" type="submit" disabled={!input || busy}>
            <Tags className="size-4" /> {busy ? tt(M.calculando) : tt(M.precificar)}
          </button>
          <button className="btn" type="button" onClick={() => (setF(EMPTY), setQ(null))}>{tt(M.limpar)}</button>
        </div>
      </form>

      <div className="min-w-0 space-y-3">
        {error ? (
          <ErrorBox error={error} onRetry={() => void run()} />
        ) : busy && !q ? (
          <Loading text={tt(M.buscando)} />
        ) : q ? (
          <>
            <p className="font-display text-lg font-bold">
              {q.kind === "shiny" ? "✨ " : ""}
              {q.name}
              {f.level ? <span className="text-sm font-medium text-mute">{tt(M.nv, { n: f.level })}</span> : null}
            </p>
            <Result q={q} />
          </>
        ) : (
          <div className="card p-8 text-center text-sm text-mute">
            <p className="font-semibold text-fg">{tt(M.vazioTitle)}</p>
            <p className="mt-1">{tt(M.vazioText)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
