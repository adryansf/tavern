import { AnimatePresence } from "framer-motion";
import { Bell, Crosshair, ShoppingCart, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { Modal } from "@/components/SettingsView";
import { ItemSprite } from "@/components/Sprites";
import { useAccountsMap } from "@/lib/telemetry";
import { type Deal, type Listing, type MarketItem, type Moeda, dealLabel, marketApi, secondsUntil } from "@/lib/market";
import { fmtInt, fmtShort } from "@/lib/utils";
import { useItemLabel } from "@/lib/lang";
import { BuyDialog } from "./BuyDialog";
import { RuleDialog } from "./RulesTab";
import { Chip, CurrencyToggle, ErrorBox, FilterBlock, LineChart, Loading, Money, type MoedaSel, type SortDir, SortTh, fmtCountdown, useAsync, useTick } from "./shared";
import { usePref } from "@/lib/prefs";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

/** Dia do jogo (horário de Brasília, UTC-3), o mesmo que o núcleo usa para a média de vendas por dia. */
const gameDay = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

const m = msgs({
  caroTitle: {
    pt: "15% ou mais acima da média de 7 dias: bom momento para vender",
    en: "15% or more above the 7-day average: good time to sell",
    es: "15% o más por encima del promedio de 7 días: buen momento para vender",
  },
  baratoTitle: {
    pt: "15% ou mais abaixo da média de 7 dias: bom momento para comprar",
    en: "15% or more below the 7-day average: good time to buy",
    es: "15% o más por debajo del promedio de 7 días: buen momento para comprar",
  },
  anunciosUnidades: { pt: "{ads} anúncios · {units} unidades à venda", en: "{ads} listings · {units} units for sale", es: "{ads} anuncios · {units} unidades a la venta" },
  media7: { pt: "Média 7 dias:", en: "7-day average:", es: "Promedio de 7 días:" },
  vendidos: { pt: "({n} vendidos)", en: "({n} sold)", es: "({n} vendidos)" },
  tirarFav: { pt: "Tirar dos favoritos", en: "Remove from favorites", es: "Quitar de favoritos" },
  favoritar: { pt: "Favoritar", en: "Add to favorites", es: "Añadir a favoritos" },
  avisar: { pt: "Avisar", en: "Alert me", es: "Avisarme" },
  comprarSozinho: { pt: "Comprar sozinho", en: "Auto-buy", es: "Comprar solo" },
  precoMedioDia: { pt: "Preço médio de venda por dia (vendas reais)", en: "Average sale price per day (real sales)", es: "Precio promedio de venta por día (ventas reales)" },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  grafico2dias: { pt: "O gráfico aparece quando houver pelo menos 2 dias de dados.", en: "The chart shows up once there are at least 2 days of data.", es: "El gráfico aparece cuando haya al menos 2 días de datos." },
  mediaHoje: { pt: " Média de venda hoje: {v} {moeda}.", en: " Average sale today: {v} {moeda}.", es: " Promedio de venta hoy: {v} {moeda}." },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  vendaMedia: { pt: "Venda média", en: "Average sale", es: "Venta promedio" },
  menorAnunciado: { pt: "Menor preço anunciado", en: "Lowest listed price", es: "Precio anunciado más bajo" },
  nenhumAnuncio: { pt: "Nenhum anúncio em {moeda} agora.", en: "No listings in {moeda} right now.", es: "Ningún anuncio en {moeda} ahora." },
  liberaEm: { pt: "libera em {t}", en: "unlocks in {t}", es: "se libera en {t}" },
  naoLiberado: { pt: "Ainda não liberado para compra", en: "Not available to buy yet", es: "Aún no disponible para comprar" },
  comprarDeLibera: { pt: "Comprar de {v} (libera em {t})", en: "Buy from {v} (unlocks in {t})", es: "Comprar a {v} (se libera en {t})" },
  comprarDe: { pt: "Comprar de {v}", en: "Buy from {v}", es: "Comprar a {v}" },
  comprar: { pt: "Comprar", en: "Buy", es: "Comprar" },
  consultando: { pt: "Consultando o mercado…", en: "Checking the market…", es: "Consultando el mercado…" },
  busca: { pt: "Busca", en: "Search", es: "Búsqueda" },
  buscarItemPh: { pt: "Buscar item…", en: "Search item…", es: "Buscar artículo…" },
  buscarItem: { pt: "Buscar item", en: "Search item", es: "Buscar artículo" },
  mostrar: { pt: "Mostrar", en: "Show", es: "Mostrar" },
  favoritos: { pt: "Favoritos", en: "Favorites", es: "Favoritos" },
  abaixoMedia: { pt: "15% ou mais abaixo da média", en: "15% or more below the average", es: "15% o más por debajo del promedio" },
  baratos: { pt: "↓ Baratos ({n})", en: "↓ Cheap ({n})", es: "↓ Baratos ({n})" },
  queTenho: { pt: "Que tenho", en: "I own", es: "Que tengo" },
  grupo: { pt: "Grupo", en: "Group", es: "Grupo" },
  grupoHint: { pt: "De onde o item vem (mesmos grupos do pokeidleguide.io).", en: "Where the item comes from (same groups as pokeidleguide.io).", es: "De dónde viene el artículo (los mismos grupos de pokeidleguide.io)." },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  categoriaJogo: { pt: "Categoria do jogo", en: "Game category", es: "Categoría del juego" },
  todas: { pt: "Todas", en: "All", es: "Todas" },
  ordemRapida: { pt: "Ordem rápida", en: "Quick sort", es: "Orden rápido" },
  ordenar: { pt: "Ordenar", en: "Sort", es: "Ordenar" },
  pelaColuna: { pt: "Pela coluna escolhida", en: "By the chosen column", es: "Por la columna elegida" },
  legenda: {
    pt: (v: { n: number; days: number; baixo: React.ReactNode; alto: React.ReactNode }) => <><span><b className="tnum text-fg">{v.n}</b> itens</span>·{v.baixo} 15% ou mais abaixo da média de {v.days} dias ·{v.alto} 15% ou mais acima (bom para vender)</>,
    en: (v: { n: number; days: number; baixo: React.ReactNode; alto: React.ReactNode }) => <><span><b className="tnum text-fg">{v.n}</b> items</span>·{v.baixo} 15% or more below the {v.days}-day average ·{v.alto} 15% or more above (good to sell)</>,
    es: (v: { n: number; days: number; baixo: React.ReactNode; alto: React.ReactNode }) => <><span><b className="tnum text-fg">{v.n}</b> artículos</span>·{v.baixo} 15% o más por debajo del promedio de {v.days} días ·{v.alto} 15% o más por encima (bueno para vender)</>,
  },
  nenhumItem: { pt: "Nenhum item com esses filtros.", en: "No items match these filters.", es: "Ningún artículo con esos filtros." },
  colItem: { pt: "Item", en: "Item", es: "Artículo" },
  colMenor: { pt: "Menor preço", en: "Lowest price", es: "Precio más bajo" },
  colMedia: { pt: "Média {n}d", en: "{n}d avg", es: "Promedio {n}d" },
  colVs: { pt: "vs. média", en: "vs. avg", es: "vs. promedio" },
  colAnuncios: { pt: "Anúncios", en: "Listings", es: "Anuncios" },
  colUnidades: { pt: "Unidades", en: "Units", es: "Unidades" },
  voceTem: { pt: "você tem {n}", en: "you have {n}", es: "tienes {n}" },
});

const SORTS = [
  { id: "discount", label: { pt: "Maior desconto", en: "Biggest discount", es: "Mayor descuento" } as StrMsg },
  { id: "premium", label: { pt: "Mais caros (vender)", en: "Priciest (sell)", es: "Más caros (vender)" } as StrMsg },
  { id: "cheap", label: { pt: "Menor preço", en: "Lowest price", es: "Precio más bajo" } as StrMsg },
  { id: "supply", label: { pt: "Mais ofertas", en: "Most offers", es: "Más ofertas" } as StrMsg },
  { id: "name", label: { pt: "Nome", en: "Name", es: "Nombre" } as StrMsg },
] as const;
type SortId = (typeof SORTS)[number]["id"];

const DEAL_CLS: Record<string, string> = {
  barato: "bg-success/10 text-success",
  caro: "bg-info/10 text-info",
  justo: "bg-tile text-mute",
};
export function DealBadge({ d }: { d?: Deal }) {
  const t = useT();
  if (d !== "barato" && d !== "caro") return null; // só destaca o que vale a pena; o resto é ruído
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${DEAL_CLS[d]}`}
      title={d === "caro" ? t(m.caroTitle) : t(m.baratoTitle)}
    >
      {d === "caro" ? "↑ " : "↓ "}
      {dealLabel(d)}
    </span>
  );
}

const CATEGORY_LABEL: Record<string, StrMsg> = {
  stone: { pt: "Pedras", en: "Stones", es: "Piedras" },
  ball: { pt: "Balls", en: "Balls", es: "Balls" },
  heal: { pt: "Poções", en: "Potions", es: "Pociones" },
  revive: { pt: "Revive", en: "Revive", es: "Revivir" },
  tm: { pt: "TMs", en: "TMs", es: "MTs" },
  special: { pt: "Especiais", en: "Special", es: "Especiales" },
  loot: { pt: "Loot", en: "Loot", es: "Botín" },
  fragment: { pt: "Fragmentos", en: "Fragments", es: "Fragmentos" },
  key: { pt: "Chaves", en: "Keys", es: "Llaves" },
};

/** Detalhe de um item: anúncios, gráfico de preço e atalhos (alerta, sniper, compra). */
function ItemDetail({ item, moeda: initial, account, onClose, onFav }: { item: MarketItem; moeda: Moeda; account: number | undefined; onClose: () => void; onFav: () => void }) {
  const t = useT();
  const L = useItemLabel();
  const [moeda, setMoeda] = useState<Moeda>(initial);
  const [buy, setBuy] = useState<Listing | null>(null);
  const [rule, setRule] = useState<"alert" | "snipe" | null>(null);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  const ls = useAsync(async () => {
    const r = await marketApi.item(item.id, moeda, account);
    setFetchedAt(Date.now());
    return r;
  }, [item.id, moeda, account], { every: 10000 });
  const sales = useAsync(() => marketApi.sales(item.id, moeda, account), [item.id, moeda, account]);
  useTick();
  const drift = ls.data ? ls.data.now - fetchedAt : 0;
  const rows = ls.data?.listings ?? [];
  const best = rows[0]?.preco;

  return (
    <Modal title={L(item.name, item.id)} onClose={onClose} wide>
      <div className="flex flex-wrap items-center gap-3">
        <ItemSprite icon={item.icon} size={44} alt="" />
        <div className="min-w-0 flex-1">
          <p className="text-sm text-mute">
            {t(m.anunciosUnidades, { ads: fmtInt(item.ads), units: fmtShort(item.units) })}
          </p>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            {t(m.media7)} <Money v={moeda === "orb" ? item.avgOrb : item.avgGold} moeda={moeda} short />
            {moeda === "orb" && item.soldOrb ? <span className="text-xs text-mute">{t(m.vendidos, { n: fmtShort(item.soldOrb) })}</span> : null}
            {moeda === "gold" && item.soldGold ? <span className="text-xs text-mute">{t(m.vendidos, { n: fmtShort(item.soldGold) })}</span> : null}
          </p>
        </div>
        <button className="btn" onClick={onFav} aria-pressed={item.fav} title={item.fav ? t(m.tirarFav) : t(m.favoritar)}>
          <Star className={`size-4 ${item.fav ? "fill-brand text-brand" : ""}`} />
        </button>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <CurrencyToggle value={moeda} onChange={(c) => setMoeda(c as Moeda)} />
        <div className="grid grid-cols-2 gap-1.5 sm:flex">
          <button className="btn" onClick={() => setRule("alert")}>
            <Bell className="size-4" /> {t(m.avisar)}
          </button>
          <button className="btn" onClick={() => setRule("snipe")}>
            <Crosshair className="size-4" /> {t(m.comprarSozinho)}
          </button>
        </div>
      </div>

      <div className="tile p-3">
        <p className="label mb-2">{t(m.precoMedioDia)}</p>
        {sales.loading ? (
          <p className="text-sm text-mute">{t(m.carregando)}</p>
        ) : sales.error ? (
          <p className="text-sm text-mute">{sales.error}</p>
        ) : (
          (() => {
            const sold = (sales.data?.sales ?? []).map((x) => ({ x: x.day, y: x.avg }));
            const lowest = new Map<string, number>();
            for (const f of sales.data?.floor ?? []) {
              const v = moeda === "orb" ? f.minOrb : f.minGold;
              if (v == null) continue;
              const day = gameDay(f.ts);
              lowest.set(day, Math.min(lowest.get(day) ?? Infinity, v));
            }
            const floor = [...lowest].sort().map(([x, y]) => ({ x, y }));
            const days = new Set([...sold, ...floor].map((p) => p.x));
            if (days.size < 2) {
              return (
                <p className="text-sm text-mute">
                  {t(m.grafico2dias)}
                  {sold[0] ? t(m.mediaHoje, { v: fmtInt(sold[0].y), moeda: moeda === "orb" ? t(m.gemas) : t(m.gold) }) : ""}
                </p>
              );
            }
            return (
              <LineChart
                series={[
                  { name: t(m.vendaMedia), color: "rgb(var(--brand))", points: sold },
                  { name: t(m.menorAnunciado), color: "#6cb6ff", points: floor },
                ].filter((x) => x.points.length > 0)}
              />
            );
          })()
        )}
      </div>

      {ls.loading && !ls.data ? (
        <Loading />
      ) : ls.error && !ls.data ? (
        <ErrorBox error={ls.error} onRetry={ls.reload} />
      ) : rows.length === 0 ? (
        <p className="tile p-4 text-center text-sm text-mute">{t(m.nenhumAnuncio, { moeda: moeda === "orb" ? t(m.gemas) : t(m.gold) })}</p>
      ) : (
        <ul className="max-h-[40vh] divide-y divide-line overflow-y-auto rounded-lg bg-tile">
          {rows.slice(0, 60).map((l) => {
            const wait = secondsUntil(l.compravelEm, drift);
            return (
              <li key={l.id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline gap-2">
                    <Money v={l.preco} moeda={l.moeda} className="text-[15px] font-semibold" />
                    {best && l.preco > best ? <span className="text-xs text-mute">+{Math.round(((l.preco - best) / best) * 100)}%</span> : null}
                  </p>
                  <p className="mt-0.5 flex items-center gap-x-2 text-xs text-mute">
                    <span className="tnum shrink-0">{fmtInt(l.qtd)}×</span>
                    <span className="truncate">{l.vendedor}</span>
                    {wait > 0 ? <span className="tnum shrink-0 text-warning">{t(m.liberaEm, { t: fmtCountdown(wait) })}</span> : null}
                  </p>
                </div>
                <button
                  className="btn shrink-0 !px-3"
                  onClick={() => setBuy(l)}
                  disabled={wait > 0}
                  title={wait > 0 ? t(m.naoLiberado) : undefined}
                  aria-label={wait > 0 ? t(m.comprarDeLibera, { v: l.vendedor, t: fmtCountdown(wait) }) : t(m.comprarDe, { v: l.vendedor })}
                >
                  <ShoppingCart className="size-4" />
                  <span className="hidden sm:inline">{t(m.comprar)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <AnimatePresence>
        {buy && <BuyDialog listing={buy} name={L(item.name, item.id)} onClose={() => setBuy(null)} onDone={() => void ls.reload()} />}
        {rule && <RuleDialog kind={rule} preset={{ target: "item", item_id: item.id, name: item.name, moeda }} onClose={() => setRule(null)} onSaved={() => setRule(null)} />}
      </AnimatePresence>
    </Modal>
  );
}

type ColId = "name" | "price" | "avg" | "disc" | "ads" | "units";
const GROUP_RX: { id: string; label: StrMsg; rx: RegExp }[] = [
  { id: "chefe", label: { pt: "Chefes", en: "Bosses", es: "Jefes" }, rx: /\b(TM Disk Piece|Mega Stone Fragment|Mega Shiny Stone Fragment)\b/i },
  { id: "outland", label: { pt: "Outland", en: "Outland", es: "Outland" }, rx: /\b(Boss Token|Key Fragment|Shiny Stone Fragment|Bicycle Fragment)\b/i },
  { id: "pedra", label: { pt: "Pedras", en: "Stones", es: "Piedras" }, rx: /\bStone$/i },
  { id: "casa", label: { pt: "Casas, bikes e skins", en: "Houses, bikes and skins", es: "Casas, bicis y skins" }, rx: /\b(House|Bicycle|Skin)\b/i },
];
const groupOfItem = (name: string) => GROUP_RX.find((g) => g.rx.test(name))?.id ?? null;

/** Itens à venda: filtros no painel lateral e uma tabela densa que ordena por qualquer coluna. */
export function PricesTab() {
  const tt = useT();
  const L = useItemLabel();
  const [moeda, setMoeda] = usePref<MoedaSel>("mercado.precos.moeda", ["gold", "orb", "all"], "gold");
  const [q, setQ] = useState("");
  const [cat, setCat] = usePref<string>("mercado.precos.categoria", () => true, "");
  const [grp, setGrp] = useState("");
  const [onlyFav, setOnlyFav] = useState(false);
  const [onlyDeals, setOnlyDeals] = useState(false);
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [sort, setSort] = usePref<SortId>("mercado.precos.ordem", SORTS.map((s) => s.id), "discount");
  const [col, setCol] = useState<{ k: ColId; dir: SortDir } | null>(null);
  const [open, setOpen] = useState<MarketItem | null>(null);
  const ov = useAsync(() => marketApi.overview(), [], { every: 30000 });
  const [favs, setFavs] = useState<Record<number, boolean>>({});
  const accounts = useAccountsMap();
  const owned = useMemo(() => {
    const m: Record<number, number> = {};
    for (const a of Object.values(accounts)) for (const it of a.inventory?.items ?? []) m[it.id] = (m[it.id] ?? 0) + it.qty;
    return m;
  }, [accounts]);

  const items = useMemo(() => (ov.data?.items ?? []).map((i) => (i.id in favs ? { ...i, fav: favs[i.id] } : i)), [ov.data, favs]);
  const cats = useMemo(() => Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort(), [items]);

  const price = (i: MarketItem) => (moeda === "orb" ? i.minOrb : moeda === "gold" ? i.minGold : (i.minGold ?? i.minOrb));
  const avg = (i: MarketItem) => (moeda === "orb" ? i.avgOrb : moeda === "gold" ? i.avgGold : i.minGold != null ? i.avgGold : i.avgOrb);
  const deal = (i: MarketItem): Deal | undefined => (moeda === "orb" ? i.dealOrb : moeda === "gold" ? i.dealGold : i.dealGold === "barato" || i.dealOrb === "barato" ? "barato" : (i.dealGold ?? i.dealOrb));
  const disc = (p: number | null | undefined, a: number | null | undefined) => (p && a && p >= a * 0.1 ? (a - p) / a : -1); // < 10% da média = preço de fachada
  const discount = (i: MarketItem) =>
    moeda === "all" ? Math.max(disc(i.minGold, i.avgGold), disc(i.minOrb, i.avgOrb)) : disc(price(i), avg(i));
  /** Quanto o menor preço está acima da média (0.5 = +50%); -1 = sem dado ou preço de fachada. */
  const premium = (i: MarketItem) => {
    const one = (p: number | null | undefined, a: number | null | undefined) => (p && a && p >= a * 0.1 ? (p - a) / a : -1);
    return moeda === "all" ? Math.max(one(i.minGold, i.avgGold), one(i.minOrb, i.avgOrb)) : one(price(i), avg(i));
  };

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    const out = items.filter(
      (i) =>
        price(i) != null &&
        (!t || i.name.toLowerCase().includes(t) || L(i.name, i.id).toLowerCase().includes(t)) &&
        (!cat || i.category === cat) &&
        (!grp || groupOfItem(i.name) === grp) &&
        (!onlyFav || i.fav) &&
        (!onlyDeals || deal(i) === "barato") &&
        (!onlyOwned || owned[i.id]),
    );
    if (col) {
      const v = (i: MarketItem): number | string =>
        col.k === "name" ? L(i.name, i.id) : col.k === "price" ? (price(i) ?? -1) : col.k === "avg" ? (avg(i) ?? -1) : col.k === "disc" ? discount(i) : col.k === "ads" ? i.ads : i.units;
      const m = col.dir === "asc" ? 1 : -1;
      out.sort((a, b) => {
        const x = v(a);
        const y = v(b);
        return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * m;
      });
    } else
      out.sort((a, b) =>
        sort === "discount" ? discount(b) - discount(a) : sort === "premium" ? premium(b) - premium(a) : sort === "cheap" ? (price(a) ?? 0) - (price(b) ?? 0) : sort === "supply" ? b.units - a.units : L(a.name, a.id).localeCompare(L(b.name, b.id)),
      );
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, q, cat, grp, onlyFav, onlyDeals, onlyOwned, sort, col, moeda, L, owned]);

  const onSort = (k: ColId) => setCol((c) => (c?.k === k ? { k, dir: c.dir === "asc" ? "desc" : "asc" } : { k, dir: k === "name" ? "asc" : "desc" }));
  const cheapCount = useMemo(() => items.filter((i) => price(i) != null && deal(i) === "barato").length, // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, moeda]);

  const toggleFav = async (i: MarketItem) => {
    setFavs((f) => ({ ...f, [i.id]: !i.fav }));
    try {
      await marketApi.setFav(i.id, !i.fav);
    } catch {
      setFavs((f) => ({ ...f, [i.id]: i.fav }));
    }
  };

  if (ov.loading && !ov.data) return <Loading text={tt(m.consultando)} />;
  if (ov.error && !ov.data) return <ErrorBox error={ov.error} onRetry={ov.reload} />;
  const both = moeda === "all";
  const sortKey = col?.k ?? ("" as ColId);
  const sortDir = col?.dir ?? "desc";

  return (
    <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="card h-fit overflow-hidden lg:sticky lg:top-4">
        <FilterBlock title={tt(m.busca)}>
          <input className="field w-full" type="search" placeholder={tt(m.buscarItemPh)} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tt(m.buscarItem)} />
          <CurrencyToggle value={moeda} onChange={setMoeda} allowAll className="w-full [&>button]:!flex-1 [&>button]:!px-2" />
        </FilterBlock>
        <FilterBlock title={tt(m.mostrar)}>
          <div className="flex flex-wrap gap-1">
            <Chip on={onlyFav} onClick={() => setOnlyFav(!onlyFav)}>
              <Star className={`size-3 ${onlyFav ? "fill-brand text-brand" : ""}`} /> {tt(m.favoritos)}
            </Chip>
            <Chip on={onlyDeals} onClick={() => setOnlyDeals(!onlyDeals)} title={tt(m.abaixoMedia)}>{tt(m.baratos, { n: cheapCount })}</Chip>
            <Chip on={onlyOwned} onClick={() => setOnlyOwned(!onlyOwned)}>{tt(m.queTenho)}</Chip>
          </div>
        </FilterBlock>
        <FilterBlock title={tt(m.grupo)} hint={tt(m.grupoHint)}>
          <div className="flex flex-wrap gap-1">
            <Chip on={!grp} onClick={() => setGrp("")}>{tt(m.todos)}</Chip>
            {GROUP_RX.map((g) => (
              <Chip key={g.id} on={grp === g.id} onClick={() => setGrp(grp === g.id ? "" : g.id)}>{tt(g.label)}</Chip>
            ))}
          </div>
        </FilterBlock>
        <FilterBlock title={tt(m.categoriaJogo)}>
          <div className="flex flex-wrap gap-1">
            <Chip on={!cat} onClick={() => setCat("")}>{tt(m.todas)}</Chip>
            {cats.map((c) => (
              <Chip key={c} on={cat === c} onClick={() => setCat(cat === c ? "" : c)}>{CATEGORY_LABEL[c] ? tt(CATEGORY_LABEL[c]) : c}</Chip>
            ))}
          </div>
        </FilterBlock>
        <FilterBlock title={tt(m.ordemRapida)}>
          <select className="field w-full" value={col ? "" : sort} onChange={(e) => (setSort(e.target.value as SortId), setCol(null))} aria-label={tt(m.ordenar)}>
            {col && <option value="">{tt(m.pelaColuna)}</option>}
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>{tt(s.label)}</option>
            ))}
          </select>
        </FilterBlock>
      </aside>

      <div className="min-w-0 space-y-2">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-mute">
          {tt(m.legenda, { n: rows.length, days: ov.data?.days ?? 7, baixo: <DealBadge d="barato" />, alto: <DealBadge d="caro" /> })}
        </p>
        {rows.length === 0 ? (
          <p className="card p-8 text-center text-sm text-mute">{tt(m.nenhumItem)}</p>
        ) : (
          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-line bg-tile/60">
                  <tr>
                    <SortTh k="name" sort={sortKey} dir={sortDir} onSort={onSort}>{tt(m.colItem)}</SortTh>
                    <SortTh k="price" sort={sortKey} dir={sortDir} onSort={onSort} align="right">{tt(m.colMenor)}</SortTh>
                    <SortTh k="avg" sort={sortKey} dir={sortDir} onSort={onSort} align="right" className="hidden md:table-cell">{tt(m.colMedia, { n: ov.data?.days ?? 7 })}</SortTh>
                    <SortTh k="disc" sort={sortKey} dir={sortDir} onSort={onSort} align="right">{tt(m.colVs)}</SortTh>
                    <SortTh k="ads" sort={sortKey} dir={sortDir} onSort={onSort} align="right" className="hidden sm:table-cell">{tt(m.colAnuncios)}</SortTh>
                    <SortTh k="units" sort={sortKey} dir={sortDir} onSort={onSort} align="right" className="hidden lg:table-cell">{tt(m.colUnidades)}</SortTh>
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((i) => {
                    const p = price(i);
                    const a = avg(i);
                    const d = discount(i);
                    const pr = premium(i);
                    return (
                      <tr key={i.id} className="cursor-pointer transition-colors hover:bg-tile" onClick={() => setOpen(i)}>
                        <td className="px-3 py-2">
                          <span className="flex min-w-0 items-center gap-2.5">
                            <ItemSprite icon={i.icon} size={32} alt="" />
                            <span className="min-w-0">
                              <span className="line-clamp-2 font-semibold leading-tight">{L(i.name, i.id)}</span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-mute">
                                <DealBadge d={deal(i)} />
                                {owned[i.id] ? <span className="tnum rounded-full bg-raised px-2 py-0.5 text-[11px] font-medium text-fg">{tt(m.voceTem, { n: fmtInt(owned[i.id]) })}</span> : null}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          {both ? (
                            <span className="flex flex-col items-end">
                              {i.minGold != null && <Money v={i.minGold} moeda="gold" short className="font-bold" />}
                              {i.minOrb != null && <Money v={i.minOrb} moeda="orb" short className="font-bold" />}
                            </span>
                          ) : (
                            <Money v={p} moeda={moeda as Moeda} short className="justify-end font-bold" />
                          )}
                        </td>
                        <td className="hidden px-3 py-2 text-right md:table-cell">
                          {both ? <span className="text-mute">—</span> : <Money v={a} moeda={moeda as Moeda} short className="justify-end text-mute" />}
                        </td>
                        <td className="tnum px-3 py-2 text-right text-xs font-semibold">
                          {d > 0.001 ? <span className="text-success">−{Math.round(d * 100)}%</span> : pr > 0.001 ? <span className={pr >= 0.15 ? "text-info" : "text-mute"}>+{Math.round(pr * 100)}%</span> : <span className="text-mute">—</span>}
                        </td>
                        <td className="tnum hidden px-3 py-2 text-right sm:table-cell">{fmtInt(i.ads)}</td>
                        <td className="tnum hidden px-3 py-2 text-right text-mute lg:table-cell">{fmtShort(i.units)}</td>
                        <td className="px-1 py-2 text-right">
                          <button
                            className="grid size-9 place-items-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"
                            onClick={(e) => (e.stopPropagation(), void toggleFav(i))}
                            aria-pressed={i.fav}
                            aria-label={i.fav ? tt(m.tirarFav) : tt(m.favoritar)}
                          >
                            <Star className={`size-[18px] ${i.fav ? "fill-brand text-brand" : ""}`} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <AnimatePresence>
        {open && (
          <ItemDetail
            key={open.id}
            item={items.find((x) => x.id === open.id) ?? open}
            moeda={moeda === "all" ? "gold" : moeda}
            account={undefined}
            onClose={() => setOpen(null)}
            onFav={() => void toggleFav(items.find((x) => x.id === open.id) ?? open)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
