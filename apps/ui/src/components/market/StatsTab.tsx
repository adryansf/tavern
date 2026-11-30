import { memo, useMemo, useState } from "react";
import { ItemSprite, PokemonSprite, ShinyMark } from "@/components/Sprites";
import { GROUP_LABEL, type GroupId, type MarketStats, type Moeda, type StatsBucket, type StatsDetail, type StatsGroup, type StatsPeriod, marketApi } from "@/lib/market";
import { fmtInt, fmtShort } from "@/lib/utils";
import { useItemLabel } from "@/lib/lang";
import { Chip, Count, CurrencyToggle, ErrorBox, KpiCard, Loading, Money, SectionHead, Seg, type SortDir, SortTh, fmtDec, fmtWhen, useAsync } from "./shared";
import { usePref } from "@/lib/prefs";
import { type StrMsg, locale, msgs, tr, useT } from "@/lib/i18n";

const m = msgs({
  as: { pt: "{d} às {h}h", en: "{d} at {h}h", es: "{d} a las {h}h" },
  semBase: { pt: "sem base", en: "no baseline", es: "sin base" },
  hourRange: { pt: "{d}, {a}h às {b}h", en: "{d}, {a}h to {b}h", es: "{d}, de {a}h a {b}h" },
  hourSpan: { pt: "{a}h às {b}h", en: "{a}h to {b}h", es: "{a}h a {b}h" },
  horas: {
    pt: (v: { n: number }) => `${v.n} ${v.n === 1 ? "hora" : "horas"}`,
    en: (v: { n: number }) => `${v.n} ${v.n === 1 ? "hour" : "hours"}`,
    es: (v: { n: number }) => `${v.n} ${v.n === 1 ? "hora" : "horas"}`,
  },
  dias: { pt: "{n} dias", en: "{n} days", es: "{n} días" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  nenhuma24: { pt: "Nenhuma venda em {unit} nas últimas 24 horas.", en: "No sales in {unit} in the last 24 hours.", es: "Ninguna venta en {unit} en las últimas 24 horas." },
  resumo24: {
    pt: (v: { total: React.ReactNode; sales: string; h: string }) => <>Nas últimas 24 horas foram vendidos <b className="font-semibold">{v.total}</b> em <b className="tnum">{v.sales}</b> vendas.<span className="text-mute"> A hora mais forte foi {v.h}h.</span></>,
    en: (v: { total: React.ReactNode; sales: string; h: string }) => <>In the last 24 hours, <b className="font-semibold">{v.total}</b> was sold in <b className="tnum">{v.sales}</b> sales.<span className="text-mute"> The busiest hour was {v.h}h.</span></>,
    es: (v: { total: React.ReactNode; sales: string; h: string }) => <>En las últimas 24 horas se vendieron <b className="font-semibold">{v.total}</b> en <b className="tnum">{v.sales}</b> ventas.<span className="text-mute"> La hora más fuerte fue a las {v.h}h.</span></>,
  },
  valorHoraAria: { pt: "Valor vendido por hora em {unit}", en: "Value sold per hour in {unit}", es: "Valor vendido por hora en {unit}" },
  barAria: { pt: "{range}: {sales} vendas, {vol} {unit}", en: "{range}: {sales} sales, {vol} {unit}", es: "{range}: {sales} ventas, {vol} {unit}" },
  antesColetar: { pt: "Antes de o painel começar a coletar", en: "Before the dashboard started collecting", es: "Antes de que el panel empezara a recopilar" },
  horaForte: { pt: "Hora mais forte: {r}", en: "Busiest hour: {r}", es: "Hora más fuerte: {r}" },
  nVendas: { pt: "{n} vendas", en: "{n} sales", es: "{n} ventas" },
  itens: { pt: "Itens", en: "Items", es: "Artículos" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  toqueBarra: { pt: "Toque ou passe o mouse numa barra para ver outra hora.", en: "Tap or hover over a bar to see another hour.", es: "Toca o pasa el mouse sobre una barra para ver otra hora." },
  parcial24: {
    pt: (v: { span: string }) => <>O painel começou a coletar há <b className="text-fg">{v.span}</b>. As horas anteriores aparecem como um traço fino porque ainda não foram coletadas.</>,
    en: (v: { span: string }) => <>The dashboard started collecting <b className="text-fg">{v.span}</b> ago. Earlier hours show as a thin line because they haven't been collected yet.</>,
    es: (v: { span: string }) => <>El panel empezó a recopilar hace <b className="text-fg">{v.span}</b>. Las horas anteriores aparecen como una línea fina porque aún no se recopilaron.</>,
  },
  indexAria: { pt: "Preços dos itens: {v} no período", en: "Item prices: {v} in the period", es: "Precios de los artículos: {v} en el período" },
  indexSel: {
    pt: (v: { day: string; idx: string; d: string }) => <><b className="text-fg">{v.day}</b> · índice <b className="tnum text-fg">{v.idx}</b> ({v.d} contra o começo)</>,
    en: (v: { day: string; idx: string; d: string }) => <><b className="text-fg">{v.day}</b> · index <b className="tnum text-fg">{v.idx}</b> ({v.d} vs. the start)</>,
    es: (v: { day: string; idx: string; d: string }) => <><b className="text-fg">{v.day}</b> · índice <b className="tnum text-fg">{v.idx}</b> ({v.d} respecto al inicio)</>,
  },
  indexHint: { pt: "Linha tracejada = preços do primeiro dia. Toque na linha para ver cada dia.", en: "Dashed line = prices on the first day. Tap the line to see each day.", es: "Línea discontinua = precios del primer día. Toca la línea para ver cada día." },
  semColeta: {
    pt: "Ainda não há vendas coletadas neste período. O painel coleta sozinho enquanto uma conta estiver online.",
    en: "No sales collected in this period yet. The dashboard collects on its own while an account is online.",
    es: "Aún no hay ventas recopiladas en este período. El panel recopila solo mientras una cuenta esté en línea.",
  },
  pico: {
    pt: (v: { h: number }) => <>O pico de vendas é às <b className="font-semibold text-fg">{v.h}h</b>.</>,
    en: (v: { h: number }) => <>Sales peak at <b className="font-semibold text-fg">{v.h}h</b>.</>,
    es: (v: { h: number }) => <>El pico de ventas es a las <b className="font-semibold text-fg">{v.h}h</b>.</>,
  },
  depois: { pt: " Depois vêm {list}.", en: " Then come {list}.", es: " Después vienen {list}." },
  e: { pt: " e ", en: " and ", es: " y " },
  vendasHoraAria: { pt: "Vendas por hora do dia", en: "Sales by hour of the day", es: "Ventas por hora del día" },
  hourAria: { pt: "{span}: {n} vendas", en: "{span}: {n} sales", es: "{span}: {n} ventas" },
  hourSel: { pt: "· {n} vendas ({p}% do dia)", en: "· {n} sales ({p}% of the day)", es: "· {n} ventas ({p}% del día)" },
  hourHint: { pt: "Toque numa barra para ver as vendas daquela hora. Barras em destaque são os 3 maiores picos.", en: "Tap a bar to see that hour's sales. Highlighted bars are the 3 biggest peaks.", es: "Toca una barra para ver las ventas de esa hora. Las barras destacadas son los 3 picos más altos." },
  periodoAria: { pt: "Vendas por período do dia", en: "Sales by time of day", es: "Ventas por período del día" },
  parcialHoras: {
    pt: (v: { span: string }) => <>O painel começou a coletar há <b className="text-fg">{v.span}</b>, então estes horários ainda são parciais. Eles ficam mais confiáveis a cada dia.</>,
    en: (v: { span: string }) => <>The dashboard started collecting <b className="text-fg">{v.span}</b> ago, so these hours are still partial. They get more reliable every day.</>,
    es: (v: { span: string }) => <>El panel empezó a recopilar hace <b className="text-fg">{v.span}</b>, así que estos horarios aún son parciales. Se vuelven más confiables cada día.</>,
  },
  poucas: { pt: "Poucas vendas neste período para traçar o preço.", en: "Too few sales in this period to chart the price.", es: "Pocas ventas en este período para trazar el precio." },
  mediana: { pt: "mediana", en: "median", es: "mediana" },
  media: { pt: "média", en: "average", es: "promedio" },
  priceAria: { pt: "Preço de {name}: de {a} a {b}", en: "Price of {name}: from {a} to {b}", es: "Precio de {name}: de {a} a {b}" },
  priceSel: {
    pt: (v: { day: string; kind: string; avg: string; min: string; max: string; n: string }) => <><b className="text-fg">{v.day}</b> · {v.kind} <b className="tnum text-fg">{v.avg}</b> · faixa {v.min}–{v.max} · {v.n} vendas</>,
    en: (v: { day: string; kind: string; avg: string; min: string; max: string; n: string }) => <><b className="text-fg">{v.day}</b> · {v.kind} <b className="tnum text-fg">{v.avg}</b> · range {v.min}–{v.max} · {v.n} sales</>,
    es: (v: { day: string; kind: string; avg: string; min: string; max: string; n: string }) => <><b className="text-fg">{v.day}</b> · {v.kind} <b className="tnum text-fg">{v.avg}</b> · rango {v.min}–{v.max} · {v.n} ventas</>,
  },
  priceHint: { pt: "Linha = {kind} por unidade. A faixa clara mostra onde ficou a maioria das vendas.", en: "Line = {kind} per unit. The light band shows where most sales landed.", es: "Línea = {kind} por unidad. La franja clara muestra dónde quedó la mayoría de las ventas." },
  rowAria: { pt: "{name}: {acao} o preço ao longo do tempo", en: "{name}: {acao} the price over time", es: "{name}: {acao} el precio a lo largo del tiempo" },
  esconder: { pt: "esconder", en: "hide", es: "ocultar" },
  ver: { pt: "ver", en: "show", es: "ver" },
  vendasFaixa: { pt: "{n} vendas · faixa {lo}–{hi} {unit}", en: "{n} sales · range {lo}–{hi} {unit}", es: "{n} ventas · rango {lo}–{hi} {unit}" },
  nadaComparar: { pt: "Nada com vendas suficientes para comparar.", en: "Nothing with enough sales to compare.", es: "Nada con ventas suficientes para comparar." },
  maisVendidos: { pt: "Mais vendidos", en: "Best sellers", es: "Más vendidos" },
  maisVendidosHint: { pt: "Do que mais saiu ao que saiu menos. Toque para ver o preço ao longo do tempo.", en: "From what sold most to what sold least. Tap to see the price over time.", es: "De lo que más se vendió a lo que menos. Toca para ver el precio a lo largo del tiempo." },
  mostrar: { pt: "Mostrar", en: "Show", es: "Mostrar" },
  tudo: { pt: "Tudo", en: "All", es: "Todo" },
  buscar: { pt: "Buscar item ou Pokémon", en: "Search item or Pokémon", es: "Buscar artículo o Pokémon" },
  grupo: { pt: "Grupo", en: "Group", es: "Grupo" },
  todosGrupos: { pt: "Todos os grupos", en: "All groups", es: "Todos los grupos" },
  nadaNome: { pt: "Nada com esse nome neste período.", en: "Nothing with that name in this period.", es: "Nada con ese nombre en este período." },
  semTipo: { pt: "Sem vendas deste tipo no período.", en: "No sales of this type in the period.", es: "Sin ventas de este tipo en el período." },
  menos: { pt: "Mostrar menos", en: "Show less", es: "Mostrar menos" },
  verTodos: { pt: "Ver todos ({n})", en: "See all ({n})", es: "Ver todos ({n})" },
  verTodas: { pt: "Ver todas ({n})", en: "See all ({n})", es: "Ver todas ({n})" },
  itensGold: { pt: "Itens em Gold", en: "Items in gold", es: "Artículos en oro" },
  itensGemas: { pt: "Itens em Gemas", en: "Items in gems", es: "Artículos en gemas" },
  shiny: { pt: "Shiny", en: "Shiny", es: "Shiny" },
  inflacao: { pt: "Inflação por categoria", en: "Inflation by category", es: "Inflación por categoría" },
  inflacaoHint: { pt: "Quanto os preços andaram do primeiro ao último dia do período (cesta das coisas acompanhadas).", en: "How much prices moved from the first to the last day of the period (basket of tracked things).", es: "Cuánto se movieron los precios del primer al último día del período (cesta de las cosas seguidas)." },
  coisa1: { pt: "coisa acompanhada", en: "tracked thing", es: "cosa seguida" },
  coisaN: { pt: "coisas acompanhadas", en: "tracked things", es: "cosas seguidas" },
  tendencias: { pt: "Tendências", en: "Trends", es: "Tendencias" },
  tendenciasHint: { pt: "Preço típico na primeira metade do período contra a segunda. Clique nos títulos para ordenar.", en: "Typical price in the first half of the period vs. the second. Click the headers to sort.", es: "Precio típico en la primera mitad del período frente a la segunda. Haz clic en los títulos para ordenar." },
  coisa: { pt: "Coisa", en: "Thing", es: "Cosa" },
  antes: { pt: "Antes", en: "Before", es: "Antes" },
  agora: { pt: "Agora", en: "Now", es: "Ahora" },
  variacao: { pt: "Variação", en: "Change", es: "Variación" },
  vendas: { pt: "Vendas", en: "Sales", es: "Ventas" },
  ultimosShiny: { pt: "Últimos Shiny vendidos", en: "Latest shiny sold", es: "Últimos shiny vendidos" },
  ultimosShinyHint: { pt: "Preço por unidade em Gemas. Use o Precificar para estimar o seu.", en: "Price per unit in gems. Use Pricing to estimate yours.", es: "Precio por unidad en gemas. Usa Tasar para estimar el tuyo." },
  nv: { pt: "nv. {n}", en: "lv. {n}", es: "nv. {n}" },
  notaX: { pt: " · nota {n}", en: " · score {n}", es: " · nota {n}" },
  hubDown: {
    pt: "O site de histórico (pokeidleguide.io) não respondeu, então esta tela mostra só o que o painel coletou{desde}. Tentamos de novo a cada minuto.",
    en: "The history site (pokeidleguide.io) didn't respond, so this screen only shows what the dashboard collected{desde}. We retry every minute.",
    es: "El sitio de historial (pokeidleguide.io) no respondió, así que esta pantalla muestra solo lo que el panel recopiló{desde}. Lo intentamos de nuevo cada minuto.",
  },
  desde: { pt: " desde {d}", en: " since {d}", es: " desde {d}" },
  hub: {
    pt: (v: { extra: string }) => <>Histórico do <b className="text-fg">pokeidleguide.io</b>{v.extra}. As 24 horas vêm do seu painel.</>,
    en: (v: { extra: string }) => <>History from <b className="text-fg">pokeidleguide.io</b>{v.extra}. The 24 hours come from your dashboard.</>,
    es: (v: { extra: string }) => <>Historial de <b className="text-fg">pokeidleguide.io</b>{v.extra}. Las 24 horas vienen de tu panel.</>,
  },
  hubExtra: { pt: ", com {n} vendas guardadas desde {d}", en: ", with {n} sales stored since {d}", es: ", con {n} ventas guardadas desde {d}" },
  local: { pt: "Vendas coletadas ao vivo pelo seu painel desde {d} ({n} no total).", en: "Sales collected live by your dashboard since {d} ({n} in total).", es: "Ventas recopiladas en vivo por tu panel desde {d} ({n} en total)." },
  semGuardadas: { pt: "Ainda não há vendas guardadas: o painel começa a coletar sozinho quando uma conta está online.", en: "No sales stored yet: the dashboard starts collecting on its own when an account is online.", es: "Aún no hay ventas guardadas: el panel empieza a recopilar solo cuando una cuenta está en línea." },
  precosItens: { pt: "Preços dos itens", en: "Item prices", es: "Precios de los artículos" },
  noPeriodo: { pt: "no período", en: "in the period", es: "en el período" },
  vendaMedia: { pt: "Venda média", en: "Average sale", es: "Venta promedio" },
  periodo: { pt: "Período", en: "Period", es: "Período" },
  nenhumaPeriodo: { pt: "Nenhuma venda em {unit} neste período.", en: "No sales in {unit} in this period.", es: "Ninguna venta en {unit} en este período." },
  resumoAria: { pt: "Resumo do período", en: "Period summary", es: "Resumen del período" },
  vendasFeitas: { pt: "Vendas feitas", en: "Sales made", es: "Ventas hechas" },
  unitVendido: { pt: "{unit} vendido", en: "{unit} sold", es: "{unit} vendido" },
  setas: { pt: "As setas comparam com o período anterior do mesmo tamanho.", en: "The arrows compare with the previous period of the same length.", es: "Las flechas comparan con el período anterior del mismo tamaño." },
  quantoVendido: { pt: "Quanto foi vendido", en: "How much was sold", es: "Cuánto se vendió" },
  quantoVendidoHint: { pt: "Valor em {unit} vendido a cada hora (horário de Brasília).", en: "Value in {unit} sold each hour (Brasília time).", es: "Valor en {unit} vendido cada hora (hora de Brasilia)." },
  precosHint: { pt: "Como o preço dos itens andou em relação ao primeiro dia. Acima de 100, ficou mais caro; abaixo, mais barato.", en: "How item prices moved compared with the first day. Above 100, pricier; below, cheaper.", es: "Cómo se movió el precio de los artículos respecto al primer día. Por encima de 100, más caro; por debajo, más barato." },
  horariosPico: { pt: "Horários de pico", en: "Peak hours", es: "Horas pico" },
  horariosPicoHint: { pt: "Em que horas do dia (horário de Brasília) o mercado mais vende.", en: "Which hours of the day (Brasília time) the market sells the most.", es: "En qué horas del día (hora de Brasilia) el mercado vende más." },
  maisCaros: { pt: "Ficaram mais caros", en: "Got pricier", es: "Se encarecieron" },
  maisBaratos: { pt: "Ficaram mais baratos", en: "Got cheaper", es: "Se abarataron" },
  comoLer: { pt: "Como ler esta tela", en: "How to read this screen", es: "Cómo leer esta pantalla" },
  li1: {
    pt: (v: { hub: boolean }) => <><b className="text-fg">Preço de cada item:</b> é o valor por unidade.{" "}{v.hub ? "Em 7 e 30 dias é a mediana (o valor do meio: metade das vendas saiu mais barata e metade mais cara), que não se deixa enganar por uma venda fora do comum." : "Em 24 horas é a média das vendas."}</>,
    en: (v: { hub: boolean }) => <><b className="text-fg">Price of each item:</b> it's the value per unit.{" "}{v.hub ? "For 7 and 30 days it's the median (the middle value: half the sales were cheaper and half pricier), which isn't fooled by an unusual sale." : "For 24 hours it's the average of the sales."}</>,
    es: (v: { hub: boolean }) => <><b className="text-fg">Precio de cada artículo:</b> es el valor por unidad.{" "}{v.hub ? "En 7 y 30 días es la mediana (el valor del medio: la mitad de las ventas salió más barata y la mitad más cara), que no se deja engañar por una venta fuera de lo común." : "En 24 horas es el promedio de las ventas."}</>,
  },
  li2: {
    pt: (v: { hub: boolean }) => <><b className="text-fg">Faixa</b>{" "}{v.hub ? "mostra onde ficou a maioria das vendas, sem contar os preços muito baixos ou muito altos." : "vai do menor ao maior preço vendido no período."}</>,
    en: (v: { hub: boolean }) => <><b className="text-fg">Range</b>{" "}{v.hub ? "shows where most sales landed, leaving out very low or very high prices." : "goes from the lowest to the highest price sold in the period."}</>,
    es: (v: { hub: boolean }) => <><b className="text-fg">Rango</b>{" "}{v.hub ? "muestra dónde quedó la mayoría de las ventas, sin contar los precios muy bajos o muy altos." : "va del menor al mayor precio vendido en el período."}</>,
  },
  li3: {
    pt: () => <><b className="text-fg">Setas e porcentagens</b> comparam com o período anterior do mesmo tamanho (por exemplo, 7 dias contra os 7 dias antes).</>,
    en: () => <><b className="text-fg">Arrows and percentages</b> compare with the previous period of the same length (for example, 7 days vs. the 7 days before).</>,
    es: () => <><b className="text-fg">Flechas y porcentajes</b> comparan con el período anterior del mismo tamaño (por ejemplo, 7 días frente a los 7 días anteriores).</>,
  },
  li4: {
    pt: () => <><b className="text-fg">Ficaram mais caros / Ficaram mais baratos</b> mostram as maiores altas e quedas de preço nessa comparação. Só entram coisas com pelo menos 5 vendas no período; a variação compara a mediana da primeira metade com a da segunda.</>,
    en: () => <><b className="text-fg">Got pricier / Got cheaper</b> show the biggest price rises and drops in that comparison. Only things with at least 5 sales in the period count; the change compares the median of the first half with the second.</>,
    es: () => <><b className="text-fg">Se encarecieron / Se abarataron</b> muestran las mayores subidas y bajadas de precio en esa comparación. Solo entran cosas con al menos 5 ventas en el período; la variación compara la mediana de la primera mitad con la de la segunda.</>,
  },
  li5: {
    pt: () => <><b className="text-fg">Preços dos itens</b> começa em 100 no primeiro dia. Acima de 100 ficou mais caro; abaixo, mais barato.</>,
    en: () => <><b className="text-fg">Item prices</b> starts at 100 on the first day. Above 100 it got pricier; below, cheaper.</>,
    es: () => <><b className="text-fg">Precios de los artículos</b> empieza en 100 el primer día. Por encima de 100 se encareció; por debajo, se abarató.</>,
  },
  li6: {
    pt: () => <><b className="text-fg">De onde vêm os dados:</b> 24 horas vem do seu painel, hora a hora. 7 e 30 dias vêm do pokeidleguide.io, um site da comunidade que guarda o histórico de vendas.</>,
    en: () => <><b className="text-fg">Where the data comes from:</b> 24 hours comes from your dashboard, hour by hour. 7 and 30 days come from pokeidleguide.io, a community site that keeps the sales history.</>,
    es: () => <><b className="text-fg">De dónde vienen los datos:</b> 24 horas viene de tu panel, hora a hora. 7 y 30 días vienen de pokeidleguide.io, un sitio de la comunidad que guarda el historial de ventas.</>,
  },
});

const PERIODS: { id: StatsPeriod; label: StrMsg }[] = [
  { id: "24h", label: { pt: "24 horas", en: "24 hours", es: "24 horas" } },
  { id: "7d", label: { pt: "7 dias", en: "7 days", es: "7 días" } },
  { id: "30d", label: { pt: "30 dias", en: "30 days", es: "30 días" } },
];
const BLUE = "#6cb6ff";
const BRAND = "rgb(var(--brand))";
const GRID = "rgb(var(--line))";
const SHOW_FIRST = 10;

// ------------------------------------------------------------------ formatação
const pct = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : null);
const fmtPct = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString(locale(), { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 })}%`;
/** Preço curto; Gemas baixas (10, 2,5) mostram casas decimais em vez de arredondar para zero. */
const price = (n: number | null | undefined) => (n == null ? "—" : n < 100 ? n.toLocaleString(locale(), { maximumFractionDigits: 1 }) : fmtShort(n));
const dayLabel = (k: string) => (k.length > 10 ? `${k.slice(11, 13)}h` : `${k.slice(8, 10)}/${k.slice(5, 7)}`);
const dayTitle = (k: string) => (k.length > 10 ? tr(m.as, { d: `${k.slice(8, 10)}/${k.slice(5, 7)}`, h: k.slice(11, 13) }) : `${k.slice(8, 10)}/${k.slice(5, 7)}`);
const since = (ms: number) => new Date(ms).toLocaleDateString(locale(), { day: "2-digit", month: "2-digit" });

/** Variação: verde sobe, vermelho cai. Sem número, mostra o motivo em vez de um traço mudo. */
function Delta({ value, none, suffix = "" }: { value: number | null; none?: string; suffix?: string }) {
  const t = useT();
  if (value == null) return <span className="text-xs text-mute">{none ?? t(m.semBase)}</span>;
  const up = value > 0.05;
  const down = value < -0.05;
  return (
    <span className={`tnum text-xs font-bold ${up ? "text-success" : down ? "text-danger" : "text-mute"}`}>
      {up ? "▲ " : down ? "▼ " : ""}
      {fmtPct(value)}
      {suffix && <span className="font-medium text-mute"> {suffix}</span>}
    </span>
  );
}

/** Mini gráfico de linha (sem eixos) para ver a direção do preço de relance. */
function Spark({ values, tone }: { values: number[]; tone: "up" | "down" | "flat" }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  const W = 64;
  const H = 22;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 2 - ((v - lo) / span) * (H - 4)}`).join(" ");
  const color = tone === "up" ? "#5fd6a4" : tone === "down" ? "#ff7a59" : "#8f96ad";
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="shrink-0" aria-hidden>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// ------------------------------------------------------------------ gráficos (SVG simples, sem biblioteca)
/** Completa os baldes sem venda com zero (hora a hora nas 24 h). Chaves em horário de Brasília. */
function fill(series: StatsBucket[], now: number): StatsBucket[] {
  const byKey = new Map(series.map((b) => [b.k, b]));
  const out: StatsBucket[] = [];
  for (let i = 23; i >= 0; i--) {
    const iso = new Date(now - 3 * 3_600_000 - i * 3_600_000).toISOString();
    const k = `${iso.slice(0, 10)} ${iso.slice(11, 13)}:00`;
    out.push(byKey.get(k) ?? { k, sales: 0, volume: 0, itemVolume: 0, pokemonVolume: 0 });
  }
  return out;
}

function ChartCard({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h3 className="section-title">{title}</h3>
      <p className="mb-4 mt-0.5 text-xs text-mute">{hint}</p>
      {children}
    </section>
  );
}

/** "03h às 04h" (e o dia, quando não é hoje) a partir da chave "AAAA-MM-DD HH:00" em horário de Brasília. */
const hourRange = (k: string) => {
  const h = Number(k.slice(11, 13));
  return tr(m.hourRange, { d: `${k.slice(8, 10)}/${k.slice(5, 7)}`, a: String(h).padStart(2, "0"), b: String((h + 1) % 24).padStart(2, "0") });
};

/** Valor vendido a cada hora nas últimas 24 horas. Toque numa barra para ver os números daquela hora. */
function VolumeChart({ stats }: { stats: MarketStats }) {
  const data = useMemo(() => fill(stats.series, stats.now), [stats.series, stats.now]);
  const [pick, setPick] = useState<number | null>(null);
  const t = useT();
  const unit = stats.moeda === "orb" ? t(m.gemas) : t(m.gold);
  const total = data.reduce((s, b) => s + b.volume, 0);
  const sales = data.reduce((s, b) => s + b.sales, 0);
  const max = Math.max(...data.map((b) => b.volume), 1);
  const best = data.reduce((a, b) => (b.volume > a.volume ? b : a));
  const startedAt = stats.coverage.first;
  const collectedFor = startedAt ? stats.now - startedAt : 0;
  const partial = collectedFor > 0 && collectedFor < 24 * 3_600_000;
  const hourStart = (k: string) => Date.parse(`${k.replace(" ", "T")}:00-03:00`);
  const shown = pick != null ? data[pick] : best;
  const labelAt = new Set([0, 6, 12, 18, 23]);
  if (!total) return <p className="text-sm text-mute">{t(m.nenhuma24, { unit })}</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {t(m.resumo24, { total: <Money v={total} moeda={stats.moeda} short />, sales: fmtInt(sales), h: String(Number(best.k.slice(11, 13))).padStart(2, "0") })}
      </p>

      <div>
        <div className="flex gap-1.5">
          {/* Escala: o maior valor e a metade dele, numa coluna própria para não ficar sob as barras */}
          <div className="tnum relative w-9 shrink-0 text-right text-[10px] leading-none text-mute" aria-hidden>
            <span className="absolute right-0 top-0">{fmtShort(max)}</span>
            <span className="absolute right-0 top-1/2 -translate-y-1/2">{fmtShort(max / 2)}</span>
          </div>
          <div className="relative min-w-0 flex-1">
            {[0, 50, 100].map((p) => (
              <div key={p} className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: `${p}%` }} />
            ))}
            <div className="relative flex h-40 items-stretch gap-[3px] sm:h-48" role="group" aria-label={t(m.valorHoraAria, { unit })}>
              {data.map((b, i) => {
                const empty = startedAt != null && hourStart(b.k) + 3_600_000 <= startedAt;   // antes de o painel começar a coletar
                return (
                  <button
                    key={b.k}
                    type="button"
                    onClick={() => setPick(pick === i ? null : i)}
                    onMouseEnter={() => setPick(i)}
                    onFocus={() => setPick(i)}
                    aria-label={t(m.barAria, { range: hourRange(b.k), sales: fmtInt(b.sales), vol: fmtInt(b.volume), unit })}
                    aria-pressed={pick === i}
                    className="relative flex min-w-0 flex-1 flex-col-reverse rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {empty ? (
                      <span className="block w-full rounded-sm bg-line/60" style={{ height: 3 }} title={t(m.antesColetar)} />
                    ) : (
                      <>
                        <span className="block w-full" style={{ height: `${(b.itemVolume / max) * 100}%`, background: BLUE, opacity: pick != null && pick !== i ? 0.45 : 1 }} />
                        <span className="block w-full rounded-t-sm" style={{ height: `${(b.pokemonVolume / max) * 100}%`, background: BRAND, opacity: pick != null && pick !== i ? 0.45 : 1 }} />
                        {b.volume === 0 && <span className="block w-full rounded-sm bg-line" style={{ height: 3 }} />}
                      </>
                    )}
                    {pick === i && <span className="pointer-events-none absolute inset-0 rounded-sm ring-1 ring-fg/60" aria-hidden />}
                  </button>
                );
              })}
            </div>
            <div className="mt-1 flex gap-[3px] text-[11px] text-mute" aria-hidden>
              {data.map((b, i) => (
                <span key={b.k} className="relative min-w-0 flex-1">
                  {labelAt.has(i) && <span className="absolute top-0 -translate-x-1/2 whitespace-nowrap" style={{ left: i === 0 ? "30%" : i === 23 ? "70%" : "50%" }}>{b.k.slice(11, 13)}h</span>}
                  &nbsp;
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-lg bg-tile px-3 py-2.5" aria-live="polite">
        <p className="text-xs font-semibold text-mute">{pick != null ? hourRange(shown.k) : t(m.horaForte, { r: hourRange(shown.k) })}</p>
        <p className="tnum mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
          <b className="font-display text-lg font-bold"><Money v={shown.volume} moeda={stats.moeda} short /></b>
          <span className="text-mute">{t(m.nVendas, { n: fmtInt(shown.sales) })}</span>
        </p>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: BLUE }} /> {t(m.itens)} <Money v={shown.itemVolume} moeda={stats.moeda} short />
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: BRAND }} /> {t(m.pokemon)} <Money v={shown.pokemonVolume} moeda={stats.moeda} short />
          </span>
        </p>
        {pick == null && <p className="mt-1.5 text-[11px] text-mute">{t(m.toqueBarra)}</p>}
      </div>

      {partial && (
        <p className="rounded-lg bg-tile px-2.5 py-2 text-xs text-mute">
          {t(m.parcial24, { span: spanLabel(collectedFor) })}
        </p>
      )}
    </div>
  );
}

/** Linha de preços em geral: 100 = o começo do período. */
function IndexChart({ index }: { index: NonNullable<MarketStats["index"]> }) {
  const pts = index.points;
  const t = useT();
  const [pick, setPick] = useState<number | null>(null);
  const vals = pts.map((p) => p.index);
  const rawLo = Math.min(...vals, 100);
  const rawHi = Math.max(...vals, 100);
  const margin = (rawHi - rawLo || 1) * 0.15;
  const lo = rawLo - margin;
  const span = rawHi + margin - lo;
  const W = 600;
  const H = 140;
  const pad = 8;
  const x = (i: number) => pad + (i / (pts.length - 1)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
  const line = pts.map((p, i) => `${x(i)},${y(p.index)}`).join(" ");
  const sel = pick != null ? pts[pick] : null;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-manipulation" role="img" aria-label={t(m.indexAria, { v: fmtPct(index.change) })}>
        <line x1={pad} x2={W - pad} y1={y(100)} y2={y(100)} stroke="rgb(var(--mute))" strokeWidth="1" strokeDasharray="4 4" />
        <polygon points={`${x(0)},${H - pad} ${line} ${x(pts.length - 1)},${H - pad}`} fill={BRAND} opacity="0.1" />
        <polyline points={line} fill="none" stroke={BRAND} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <g key={p.day} onMouseEnter={() => setPick(i)} onClick={() => setPick(i)}>
            <rect x={x(i) - (W - pad * 2) / (pts.length - 1) / 2} y={0} width={(W - pad * 2) / (pts.length - 1)} height={H} fill="transparent" />
            {pick === i && <circle cx={x(i)} cy={y(p.index)} r="5" fill={BRAND} stroke="rgb(var(--void))" strokeWidth="2" />}
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-mute">
        <span>{dayLabel(pts[0].day)}</span>
        <span>{dayLabel(pts[pts.length - 1].day)}</span>
      </div>
      <p className="mt-2 min-h-8 text-xs text-mute" aria-live="polite">
        {sel ? (
          t(m.indexSel, { day: dayTitle(sel.day), idx: sel.index.toLocaleString(locale(), { maximumFractionDigits: 1 }), d: fmtPct(sel.index - 100) })
        ) : (
          t(m.indexHint)
        )}
      </p>
    </div>
  );
}

const PARTS = [
  { id: "madrugada", label: { pt: "Madrugada", en: "Overnight", es: "Madrugada" } as StrMsg, range: "0h–6h", from: 0, to: 6 },
  { id: "manha", label: { pt: "Manhã", en: "Morning", es: "Mañana" } as StrMsg, range: "6h–12h", from: 6, to: 12 },
  { id: "tarde", label: { pt: "Tarde", en: "Afternoon", es: "Tarde" } as StrMsg, range: "12h–18h", from: 12, to: 18 },
  { id: "noite", label: { pt: "Noite", en: "Evening", es: "Noche" } as StrMsg, range: "18h–24h", from: 18, to: 24 },
] as const;
const hourSpan = (h: number) => tr(m.hourSpan, { a: h, b: (h + 1) % 24 });
/** "5 horas" ou "3 dias": há quanto tempo o painel coleta as vendas desta tela. */
const spanLabel = (ms: number) => {
  const h = Math.max(1, Math.round(ms / 3_600_000));
  return h < 48 ? tr(m.horas, { n: h }) : tr(m.dias, { n: Math.round(h / 24) });
};

/** Em que horas do dia (horário de Brasília) o mercado vende mais. Toque numa barra para ver o número exato. */
function HoursChart({ hours, from, now }: { hours: MarketStats["hours"]; from: number | null; now: number }) {
  const t = useT();
  const [pick, setPick] = useState<number | null>(null);
  const byH = new Map(hours.map((h) => [h.h, h.sales]));
  const data = Array.from({ length: 24 }, (_, h) => ({ h, sales: byH.get(h) ?? 0 }));
  const total = data.reduce((s, d) => s + d.sales, 0);
  if (!total) return <p className="text-sm text-mute">{t(m.semColeta)}</p>;
  const max = Math.max(...data.map((d) => d.sales), 1);
  const top = [...data].sort((a, b) => b.sales - a.sales).slice(0, 3).filter((d) => d.sales > 0);
  const peak = new Set(top.map((d) => d.h));
  const share = (n: number) => Math.round((n / total) * 100);
  const parts = PARTS.map((p) => ({ ...p, sales: data.filter((d) => d.h >= p.from && d.h < p.to).reduce((s, d) => s + d.sales, 0) }));
  const bestPart = parts.reduce((a, b) => (b.sales > a.sales ? b : a));
  const covered = from ? now - from : 0;
  const partial = covered > 0 && covered < 3 * 86_400_000;
  const sel = pick != null ? data[pick] : null;
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {t(m.pico, { h: top[0].h })}
        {top.length > 1 && <span className="text-mute">{t(m.depois, { list: top.slice(1).map((d) => `${d.h}h`).join(t(m.e)) })}</span>}
      </p>

      <div>
        <div className="flex h-28 items-stretch gap-[3px]" role="group" aria-label={t(m.vendasHoraAria)}>
          {data.map((d) => (
            <button
              key={d.h}
              type="button"
              onClick={() => setPick(pick === d.h ? null : d.h)}
              onMouseEnter={() => setPick(d.h)}
              onFocus={() => setPick(d.h)}
              aria-label={t(m.hourAria, { span: hourSpan(d.h), n: fmtInt(d.sales) })}
              aria-pressed={pick === d.h}
              className="group relative flex min-w-0 flex-1 items-end rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            >
              <span
                className="block w-full rounded-t-sm transition-opacity"
                style={{ height: `${d.sales ? Math.max((d.sales / max) * 100, 6) : 3}%`, background: pick === d.h ? "rgb(var(--fg))" : peak.has(d.h) ? BRAND : d.sales ? "#3a4057" : "#2c3142", opacity: pick != null && pick !== d.h ? 0.55 : 1 }}
              />
            </button>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-mute" aria-hidden>
          {[0, 6, 12, 18].map((h) => (
            <span key={h}>{h}h</span>
          ))}
          <span>24h</span>
        </div>
        <p className="mt-1.5 min-h-5 text-xs" aria-live="polite">
          {sel ? (
            <>
              <b className="text-fg">{hourSpan(sel.h)}</b> <span className="text-mute">{t(m.hourSel, { n: fmtInt(sel.sales), p: share(sel.sales) })}</span>
            </>
          ) : (
            <span className="text-mute">{t(m.hourHint)}</span>
          )}
        </p>
      </div>

      <div className="grid grid-cols-4 gap-1.5" aria-label={t(m.periodoAria)}>
        {parts.map((p) => (
          <div key={p.id} className={`rounded-well px-1.5 py-2 text-center ${p.id === bestPart.id ? "bg-brand/10" : "bg-tile"}`}>
            <p className={`tnum font-display text-base font-bold leading-none ${p.id === bestPart.id ? "text-brand" : ""}`}>{share(p.sales)}%</p>
            <p className="mt-1 text-[11px] font-medium leading-tight">{t(p.label)}</p>
            <p className="text-[10px] leading-tight text-mute">{p.range}</p>
          </div>
        ))}
      </div>

      {partial && (
        <p className="rounded-lg bg-tile px-2.5 py-2 text-xs text-mute">
          {t(m.parcialHoras, { span: spanLabel(covered) })}
        </p>
      )}
    </div>
  );
}

/** Preço de um item ao longo do tempo: linha = preço típico, faixa clara = onde a maioria das vendas ficou. */
function PriceChart({ detail }: { detail: StatsDetail }) {
  const L = useItemLabel();
  const tt = useT();
  const pts = detail.points.filter((p) => p.avg != null);
  const [pick, setPick] = useState<number | null>(null);
  if (pts.length < 2) return <p className="text-sm text-mute">{tt(m.poucas)}</p>;
  const lo = Math.min(...pts.map((p) => p.min));
  const hi = Math.max(...pts.map((p) => p.max));
  const span = hi - lo || 1;
  const W = 600;
  const H = 140;
  const pad = 8;
  const step = (W - pad * 2) / (pts.length - 1);
  const x = (i: number) => pad + i * step;
  const y = (v: number) => pad + (1 - (v - lo) / span) * (H - pad * 2);
  const band = `${pts.map((p, i) => `${x(i)},${y(p.max)}`).join(" ")} ${[...pts].reverse().map((p, i) => `${x(pts.length - 1 - i)},${y(p.min)}`).join(" ")}`;
  const sel = pick != null ? pts[pick] : null;
  const kind = detail.source === "hub" ? tt(m.mediana) : tt(m.media);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full touch-manipulation" role="img" aria-label={tt(m.priceAria, { name: L(detail.name), a: price(pts[0].avg), b: price(pts[pts.length - 1].avg) })}>
        {[0.25, 0.5, 0.75].map((t) => (
          <line key={t} x1={pad} x2={W - pad} y1={H * t} y2={H * t} stroke={GRID} strokeWidth="1" />
        ))}
        <polygon points={band} fill={BLUE} opacity="0.16" />
        <polyline fill="none" stroke={BLUE} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" points={pts.map((p, i) => `${x(i)},${y(p.avg as number)}`).join(" ")} />
        {pts.map((p, i) => (
          <g key={p.k} onMouseEnter={() => setPick(i)} onClick={() => setPick(i)}>
            <rect x={x(i) - step / 2} y={0} width={step} height={H} fill="transparent" />
            {pick === i && <circle cx={x(i)} cy={y(p.avg as number)} r="5" fill={BLUE} stroke="rgb(var(--void))" strokeWidth="2" />}
          </g>
        ))}
      </svg>
      <div className="mt-1 flex justify-between text-[11px] text-mute">
        <span>{dayLabel(pts[0].k)}</span>
        <span>{dayLabel(pts[pts.length - 1].k)}</span>
      </div>
      <p className="mt-2 min-h-8 text-xs text-mute" aria-live="polite">
        {sel ? (
          tt(m.priceSel, { day: dayTitle(sel.k), kind, avg: price(sel.avg), min: price(sel.min), max: price(sel.max), n: fmtInt(sel.sales) })
        ) : (
          tt(m.priceHint, { kind })
        )}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ resumo e listas
function Stat({ label, children, delta }: { label: string; children: React.ReactNode; delta: React.ReactNode }) {
  return (
    <div className="min-w-0 px-3 py-3 sm:px-5 sm:py-4">
      <p className="text-xs font-medium leading-tight text-mute sm:text-sm">{label}</p>
      <p className="tnum mt-1.5 truncate font-display text-xl font-bold leading-none tracking-tight sm:text-[2rem]">{children}</p>
      <div className="mt-1.5">{delta}</div>
    </div>
  );
}

function Thumb({ g }: { g: StatsGroup }) {
  return g.kind === "pokemon" ? <PokemonSprite looktype={g.look} species={g.species} size={38} /> : <ItemSprite icon={g.icon} size={34} />;
}
const tone = (c: number | null): "up" | "down" | "flat" => (c == null ? "flat" : c > 0.05 ? "up" : c < -0.05 ? "down" : "flat");

const GroupRow = memo(function GroupRow({ g, moeda, open, onToggle, trailing = "price", children }: { g: StatsGroup; moeda: Moeda; open: boolean; onToggle: () => void; trailing?: "price" | "move"; children?: React.ReactNode }) {
  const L = useItemLabel();
  const t = useT();
  return (
    <li>
      <button
        className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-tile focus-visible:bg-tile focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand ${open ? "bg-tile" : ""}`}
        onClick={onToggle}
        aria-expanded={open}
        aria-label={t(m.rowAria, { name: L(g.name), acao: open ? t(m.esconder) : t(m.ver) })}
      >
        <span className="grid size-10 shrink-0 place-items-center">
          <Thumb g={g} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 font-semibold">
            {g.shiny && <ShinyMark />}
            <span className="truncate">{L(g.name)}</span>
          </span>
          <span className="tnum block truncate text-xs text-mute">
            {trailing === "move" ? t(m.nVendas, { n: fmtInt(g.sales) }) : g.low != null && g.high != null ? t(m.vendasFaixa, { n: fmtInt(g.sales), lo: price(g.low), hi: price(g.high), unit: moeda === "orb" ? t(m.gemas) : t(m.gold) }) : t(m.nVendas, { n: fmtInt(g.sales) })}
          </span>
        </span>
        {trailing === "move" && g.spark.length > 1 && <Spark values={g.spark} tone={tone(g.change)} />}
        <span className="shrink-0 text-right">
          <Money v={g.typical} moeda={moeda} short className="font-semibold" />
          <span className="block">
            <Delta value={g.change} none="" />
          </span>
        </span>
      </button>
      {open && <div className="border-t border-line bg-tile/50 px-3 pb-3 pt-3">{children}</div>}
    </li>
  );
});

const keyOf = (g: StatsGroup) => `${g.kind}|${g.name}|${g.shiny ? 1 : 0}`;

function Detail({ g, moeda, period }: { g: StatsGroup; moeda: Moeda; period: StatsPeriod }) {
  const d = useAsync(() => marketApi.statsDetail(g.kind, g.name, g.shiny, moeda, period), [g.kind, g.name, g.shiny, moeda, period]);
  if (d.loading && !d.data) return <Loading />;
  if (d.error && !d.data) return <ErrorBox error={d.error} onRetry={d.reload} />;
  return d.data ? <PriceChart detail={d.data} /> : null;
}

function Highlights({ title, list, moeda, period, openKey, onToggle }: { title: string; list: StatsGroup[]; moeda: Moeda; period: StatsPeriod; openKey: string | null; onToggle: (k: string) => void }) {
  const t = useT();
  return (
    <section className="card overflow-hidden">
      <h3 className="section-title px-3 pb-2 pt-3 sm:px-4 sm:pt-4">{title}</h3>
      {list.length === 0 ? (
        <p className="p-4 text-sm text-mute">{t(m.nadaComparar)}</p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((g) => {
            const k = `up|${keyOf(g)}|${title}`;
            return (
              <GroupRow key={k} g={g} moeda={moeda} trailing="move" open={openKey === k} onToggle={() => onToggle(k)}>
                {openKey === k && <Detail g={g} moeda={moeda} period={period} />}
              </GroupRow>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Ranking({ s, openKey, onToggle }: { s: MarketStats; openKey: string | null; onToggle: (k: string) => void }) {
  const [kind, setKind] = usePref<"all" | "item" | "pokemon">("mercado.analise.tipo", ["all", "item", "pokemon"], "all");
  const [q, setQ] = useState("");
  const [grp, setGrp] = useState<GroupId | "">("");
  const [all, setAll] = useState(false);
  const L = useItemLabel();
  const t = useT();
  const groupsHere = useMemo(() => Array.from(new Set(s.groups.map((g) => g.group).filter((x): x is GroupId => !!x))), [s.groups]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return s.groups.filter((g) => (kind === "all" || g.kind === kind) && (!grp || g.group === grp) && (!n || g.name.toLowerCase().includes(n) || L(g.name).toLowerCase().includes(n)));
  }, [s.groups, kind, grp, q, L]);
  const shown = all || q ? list : list.slice(0, SHOW_FIRST);
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="section-title">{t(m.maisVendidos)}</h3>
          <p className="text-xs text-mute">{t(m.maisVendidosHint)}</p>
        </div>
        <Seg
          label={t(m.mostrar)}
          value={kind}
          onChange={(v) => {
            setKind(v);
            setAll(false);
          }}
          options={[
            { id: "all", label: t(m.tudo) },
            { id: "item", label: t(m.itens) },
            { id: "pokemon", label: t(m.pokemon) },
          ]}
        />
      </div>
      <input className="field w-full" type="search" placeholder={t(m.buscar)} value={q} onChange={(e) => setQ(e.target.value)} maxLength={40} aria-label={t(m.buscar)} />
      {groupsHere.length > 0 && (
        <div className="flex flex-wrap gap-1" role="group" aria-label={t(m.grupo)}>
          <Chip on={!grp} onClick={() => setGrp("")}>{t(m.todosGrupos)}</Chip>
          {groupsHere.map((g) => (
            <Chip key={g} on={grp === g} onClick={() => setGrp(grp === g ? "" : g)}>{t(GROUP_LABEL[g])}</Chip>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <p className="card p-6 text-center text-sm text-mute">{q ? t(m.nadaNome) : t(m.semTipo)}</p>
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {shown.map((g) => {
            const k = `rank|${keyOf(g)}`;
            return (
              <GroupRow key={k} g={g} moeda={s.moeda} open={openKey === k} onToggle={() => onToggle(k)}>
                {openKey === k && <Detail g={g} moeda={s.moeda} period={s.period} />}
              </GroupRow>
            );
          })}
        </ul>
      )}
      {!q && list.length > SHOW_FIRST && (
        <button className="btn w-full" onClick={() => setAll((v) => !v)}>
          {all ? t(m.menos) : t(m.verTodos, { n: list.length })}
        </button>
      )}
    </section>
  );
}

/** Índice de preços por categoria (100 = primeiro dia do período), como a aba Inflação do pokeidleguide.io. */
function InflationRow({ s }: { s: MarketStats }) {
  const t = useT();
  const inf = s.inflation;
  if (!inf) return null;
  const cards: [StrMsg, keyof NonNullable<MarketStats["inflation"]>][] = [[m.itensGold, "itemsGold"], [m.itensGemas, "itemsOrb"], [m.pokemon, "pokemon"], [m.shiny, "shiny"]];
  const shown = cards.filter(([, k]) => inf[k]);
  if (!shown.length) return null;
  return (
    <section className="space-y-2" aria-label={t(m.inflacao)}>
      <SectionHead title={t(m.inflacao)} hint={t(m.inflacaoHint)} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {shown.map(([label, k]) => {
          const v = inf[k]!;
          return (
            <KpiCard
              key={k}
              label={t(label)}
              value={fmtPct(v.change)}
              tone={v.change > 0.5 ? "up" : v.change < -0.5 ? "down" : "flat"}
              sub={<span className="flex items-center justify-between gap-2"><Count n={v.tracked} one={t(m.coisa1)} many={t(m.coisaN)} /><Spark values={v.points.map((p) => p.index)} tone={tone(v.change)} /></span>}
            />
          );
        })}
      </div>
    </section>
  );
}

type TrendSort = "change" | "sales" | "typical" | "name";
/** Todas as tendências do período: mediana da 1ª metade × 2ª metade, ordenável. */
function TrendsTable({ s }: { s: MarketStats }) {
  const L = useItemLabel();
  const t = useT();
  const [kind, setKind] = useState<"all" | "item" | "pokemon">("all");
  const [sort, setSort] = useState<TrendSort>("change");
  const [dir, setDir] = useState<SortDir>("desc");
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const list = (s.trends ?? []).filter((g) => kind === "all" || g.kind === kind);
    const v = (g: StatsGroup): number | string => (sort === "name" ? L(g.name) : sort === "change" ? (g.change ?? -1e9) : sort === "sales" ? g.sales : (g.typical ?? -1));
    const m = dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * m;
    });
  }, [s.trends, kind, sort, dir, L]);
  if (!s.trends?.length) return null;
  const onSort = (k: TrendSort) => (k === sort ? setDir(dir === "asc" ? "desc" : "asc") : (setSort(k), setDir(k === "name" ? "asc" : "desc")));
  const shown = all ? rows : rows.slice(0, 15);
  return (
    <section className="card overflow-hidden">
      <div className="p-4">
        <SectionHead title={t(m.tendencias)} hint={t(m.tendenciasHint)}>
          <Seg label={t(m.mostrar)} value={kind} onChange={setKind} options={[{ id: "all", label: t(m.tudo) }, { id: "item", label: t(m.itens) }, { id: "pokemon", label: t(m.pokemon) }]} />
        </SectionHead>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-tile/60">
            <tr>
              <SortTh k="name" sort={sort} dir={dir} onSort={onSort}>{t(m.coisa)}</SortTh>
              <th className="hidden px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wider text-mute sm:table-cell">{t(m.antes)}</th>
              <SortTh k="typical" sort={sort} dir={dir} onSort={onSort} align="right">{t(m.agora)}</SortTh>
              <SortTh k="change" sort={sort} dir={dir} onSort={onSort} align="right">{t(m.variacao)}</SortTh>
              <SortTh k="sales" sort={sort} dir={dir} onSort={onSort} align="right" className="hidden sm:table-cell">{t(m.vendas)}</SortTh>
              <th className="hidden px-3 py-2 md:table-cell" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.map((g) => (
              <tr key={keyOf(g)} className="hover:bg-tile/50">
                <td className="px-3 py-1.5">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="grid size-8 shrink-0 place-items-center">{g.kind === "pokemon" ? <PokemonSprite looktype={g.look} species={g.species} size={30} /> : <ItemSprite icon={g.icon} size={26} />}</span>
                    {g.shiny && <ShinyMark />}
                    <span className="truncate font-medium">{L(g.name)}</span>
                    {g.group && <span className="hidden shrink-0 rounded-full bg-tile px-1.5 py-0.5 text-[10px] text-mute lg:inline">{t(GROUP_LABEL[g.group])}</span>}
                  </span>
                </td>
                <td className="hidden px-3 py-1.5 text-right sm:table-cell"><Money v={g.before ?? null} moeda={s.moeda} short className="justify-end text-mute" /></td>
                <td className="px-3 py-1.5 text-right"><Money v={g.typical} moeda={s.moeda} short className="justify-end font-semibold" /></td>
                <td className="px-3 py-1.5 text-right"><Delta value={g.change} none="—" /></td>
                <td className="tnum hidden px-3 py-1.5 text-right sm:table-cell">{fmtInt(g.sales)}</td>
                <td className="hidden px-3 py-1.5 md:table-cell"><Spark values={g.spark} tone={tone(g.change)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 15 && (
        <button className="w-full border-t border-line py-2.5 text-sm font-semibold text-mute hover:bg-tile hover:text-fg" onClick={() => setAll(!all)}>
          {all ? t(m.menos) : t(m.verTodas, { n: rows.length })}
        </button>
      )}
    </section>
  );
}

/** As últimas vendas de Shiny (Gemas), com nível, nota e potência: a melhor referência de preço deles. */
function ShinySales({ s }: { s: MarketStats }) {
  const t = useT();
  if (!s.shinySales?.length) return null;
  return (
    <section className="card overflow-hidden">
      <div className="p-4">
        <SectionHead title={t(m.ultimosShiny)} hint={t(m.ultimosShinyHint)} />
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {s.shinySales.map((x, i) => (
          <li key={i} className="flex items-center gap-3 px-3 py-2">
            <PokemonSprite looktype={x.look} species={x.species} size={36} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 font-semibold"><ShinyMark />{x.name}</p>
              <p className="tnum truncate text-xs text-mute">
                {x.level != null ? t(m.nv, { n: fmtInt(x.level) }) : ""}{x.nota != null ? t(m.notaX, { n: fmtDec(x.nota, 3) }) : ""}{x.potencia ? ` · P${x.potencia}` : ""} · {fmtWhen(x.at)}
              </p>
            </div>
            <Money v={x.price} moeda="orb" className="font-semibold" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function SourceNote({ s }: { s: MarketStats }) {
  const t = useT();
  const from = s.coverage.first ? since(s.coverage.first) : null;
  if (s.hubDown)
    return (
      <p className="rounded-well bg-danger/10 px-3 py-2 text-xs text-fg">
        {t(m.hubDown, { desde: from ? t(m.desde, { d: from }) : "" })}
      </p>
    );
  if (s.source === "hub")
    return (
      <p className="text-xs text-mute">
        {t(m.hub, { extra: from ? t(m.hubExtra, { n: fmtInt(s.coverage.count), d: from }) : "" })}
      </p>
    );
  return (
    <p className="text-xs text-mute">
      {from ? t(m.local, { d: from, n: fmtInt(s.coverage.count) }) : t(m.semGuardadas)}
    </p>
  );
}

// ------------------------------------------------------------------ aba
/** Aba Análise: quanto o servidor vende, o que ficou mais caro ou barato, horários de pico e o preço de cada coisa. */
export function StatsTab() {
  const t = useT();
  const [period, setPeriod] = usePref<StatsPeriod>("mercado.analise.periodo", ["24h", "7d", "30d"], "7d");
  const [moeda, setMoeda] = usePref<Moeda>("mercado.analise.moeda", ["gold", "orb"], "gold");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const res = useAsync(() => marketApi.stats(moeda, period), [moeda, period], { every: 60000 });
  const s = res.data;
  const toggle = (k: string) => setOpenKey((cur) => (cur === k ? null : k));
  const unit = moeda === "orb" ? t(m.gemas) : t(m.gold);
  const third = s?.index
    ? { label: t(m.precosItens), value: fmtPct(s.index.change), delta: <span className="text-xs text-mute">{t(m.noPeriodo)}</span> }
    : s && s.totals.sales
      ? { label: t(m.vendaMedia), value: <Money v={Math.round(s.totals.volume / s.totals.sales)} moeda={moeda} short />, delta: <Delta value={pct(s.totals.volume / s.totals.sales, s.totals.prevSales ? s.totals.prevVolume / s.totals.prevSales : 0)} /> }
      : null;

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          label={t(m.periodo)}
          value={period}
          onChange={(p) => {
            setPeriod(p);
            setOpenKey(null);
          }}
          options={PERIODS.map((p) => ({ id: p.id, label: t(p.label) }))}
        />
        <CurrencyToggle
          value={moeda}
          onChange={(c) => {
            if (c !== "all") {
              setMoeda(c);
              setOpenKey(null);
            }
          }}
        />
      </div>

      {res.loading && !s ? (
        <Loading />
      ) : res.error && !s ? (
        <ErrorBox error={res.error} onRetry={res.reload} />
      ) : s ? (
        <>
          <SourceNote s={s} />

          {s.totals.sales === 0 ? (
            <p className="card p-8 text-center text-sm text-mute">{t(m.nenhumaPeriodo, { unit })}</p>
          ) : (
            <>
              <section className="card grid grid-cols-3 divide-x divide-line" aria-label={t(m.resumoAria)}>
                <Stat label={t(m.vendasFeitas)} delta={<Delta value={pct(s.totals.sales, s.totals.prevSales)} />}>
                  {fmtInt(s.totals.sales)}
                </Stat>
                <Stat label={t(m.unitVendido, { unit })} delta={<Delta value={pct(s.totals.volume, s.totals.prevVolume)} />}>
                  <Money v={s.totals.volume} moeda={moeda} short />
                </Stat>
                {third && (
                  <Stat label={third.label} delta={third.delta}>
                    {third.value}
                  </Stat>
                )}
              </section>
              {s.totals.prevSales > 0 && <p className="-mt-1 px-1 text-xs text-mute">{t(m.setas)}</p>}

              <InflationRow s={s} />

              <div className={`grid gap-3 sm:gap-4 ${(s.source === "local" && s.hourly) || s.index ? "lg:grid-cols-[3fr_2fr]" : ""}`}>
                {s.source === "local" && s.hourly ? (
                  <ChartCard title={t(m.quantoVendido)} hint={t(m.quantoVendidoHint, { unit })}>
                    <VolumeChart stats={s} />
                  </ChartCard>
                ) : s.index ? (
                  <ChartCard title={t(m.precosItens)} hint={t(m.precosHint)}>
                    <IndexChart index={s.index} />
                  </ChartCard>
                ) : null}
                <ChartCard title={t(m.horariosPico)} hint={t(m.horariosPicoHint)}>
                  <HoursChart hours={s.hours} from={s.hoursFrom} now={s.now} />
                </ChartCard>
              </div>

              {(s.up.length > 0 || s.down.length > 0) && (
                <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
                  <Highlights title={t(m.maisCaros)} list={s.up} moeda={moeda} period={period} openKey={openKey} onToggle={toggle} />
                  <Highlights title={t(m.maisBaratos)} list={s.down} moeda={moeda} period={period} openKey={openKey} onToggle={toggle} />
                </div>
              )}

              <TrendsTable s={s} />

              <div className={`grid gap-3 sm:gap-4 ${s.shinySales?.length ? "xl:grid-cols-[3fr_2fr]" : ""}`}>
                <Ranking s={s} openKey={openKey} onToggle={toggle} />
                <ShinySales s={s} />
              </div>

              <details className="card px-4 py-3 text-sm text-mute">
                <summary className="cursor-pointer font-semibold text-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand">{t(m.comoLer)}</summary>
                <ul className="mt-2 list-disc space-y-1.5 pl-5">
                  <li>
                    {t(m.li1, { hub: s.source === "hub" })}
                  </li>
                  <li>
                    {t(m.li2, { hub: s.source === "hub" })}
                  </li>
                  <li>
                    {t(m.li3)}
                  </li>
                  <li>
                    {t(m.li4)}
                  </li>
                  {s.index && (
                    <li>
                    {t(m.li5)}
                  </li>
                  )}
                  <li>
                    {t(m.li6)}
                  </li>
                </ul>
              </details>
            </>
          )}
        </>
      ) : null}
    </div>
  );
}
