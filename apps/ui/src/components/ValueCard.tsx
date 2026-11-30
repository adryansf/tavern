import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { ItemSprite } from "@/components/Sprites";
import { Coin } from "@/components/ui";
import { msgs, useT } from "@/lib/i18n";
import { useItemLabel } from "@/lib/lang";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtInt, fmtShort } from "@/lib/utils";
import { type Valuation, fmtUsd, gemsToUsd } from "@/lib/valuation";

const m = msgs({
  indisponivel: { pt: "Valor do inventário indisponível agora: {e}", en: "Inventory value unavailable right now: {e}", es: "Valor del inventario no disponible ahora: {e}" },
  calculando: { pt: "Calculando o valor do inventário…", en: "Calculating inventory value…", es: "Calculando el valor del inventario…" },
  itensRaros: { pt: "Itens raros", en: "Rare items", es: "Objetos raros" },
  shiny: { pt: "Shiny", en: "Shiny", es: "Shiny" },
  aria: { pt: "Valor estimado do inventário", en: "Estimated inventory value", es: "Valor estimado del inventario" },
  valorEstimado: { pt: "Valor estimado", en: "Estimated value", es: "Valor estimado" },
  valorGemas: { pt: "Valor em Gemas", en: "Value in Gems", es: "Valor en Gemas" },
  expandirValor: { pt: "Expandir ou recolher detalhes do valor estimado", en: "Expand or collapse estimated value details", es: "Expandir o contraer detalles del valor estimado" },
  maisValem: { pt: "Os que mais valem", en: "Most valuable", es: "Los que más valen" },
  shinySuf: { pt: "{name} (shiny)", en: "{name} (shiny)", es: "{name} (shiny)" },
  nota: {
    pt: "Só entram itens raros e Pokémon shiny: itens comuns ficam de fora porque têm preço inflado por jogadores que compram deles mesmos. Raros: média de venda em Gemas dos últimos {dias} dias; shiny: mediana das vendas recentes da espécie.",
    en: "Only rare items and shiny Pokémon count: common items are left out because their prices are inflated by players buying from themselves. Rare: average sale price in Gems over the last {dias} days; shiny: median of the species' recent sales.",
    es: "Solo cuentan los objetos raros y los Pokémon shiny: los objetos comunes quedan fuera porque tienen el precio inflado por jugadores que se compran a sí mismos. Raros: promedio de venta en Gemas de los últimos {dias} días; shiny: mediana de las ventas recientes de la especie.",
  },
  semVenda: {
    pt: " {n} item(ns) raro(s) sem venda em Gemas não entram na conta.",
    en: " {n} rare item(s) with no sales in Gems aren't counted.",
    es: " {n} objeto(s) raro(s) sin ventas en Gemas no entran en la cuenta.",
  },
  semPreco: { pt: " {n} shiny sem preço ainda{calc}.", en: " {n} shiny without a price yet{calc}.", es: " {n} shiny sin precio todavía{calc}." },
  calculandoSuf: { pt: " (calculando…)", en: " (calculating…)", es: " (calculando…)" },
});

interface Line {
  key: string;
  name: string;
  icon?: string | null;
  qty: number;
  unit: number;
  total: number;
  rare: boolean;
  shiny?: boolean;
}

/** Valor estimado do inventário: itens raros e Pokémon shiny, em Gemas e em dólar. No celular fica recolhido a uma linha expansível. */
export function ValueCard({
  account,
  valuation,
  error,
  collapsible = true,
}: {
  account: string;
  valuation: Valuation | null;
  error: string | null;
  collapsible?: boolean;
}) {
  const t = useT();
  const itemLabel = useItemLabel();
  const accounts = useAccountsMap();
  const ids = useAccountIds();
  const [expanded, setExpanded] = useState(false);

  const calc = useMemo(() => {
    if (!valuation) return null;
    const lines = new Map<string, Line>();
    let unpriced = 0;
    for (const id of ids) {
      if (account !== "all" && account !== id) continue;
      for (const i of accounts[id]?.inventory?.items ?? []) {
        if (i.qty <= 0 || !i.rare) continue; // itens comuns têm preço inflado por quem compra de si mesmo: ficam fora
        const unit = valuation.items[String(i.id)]?.gems;
        if (!unit) {
          unpriced++;
          continue;
        }
        const k = `i${i.id}`;
        const l = lines.get(k) ?? { key: k, name: i.name, icon: i.icon, qty: 0, unit, total: 0, rare: !!i.rare };
        l.qty += i.qty;
        l.total = l.qty * unit;
        lines.set(k, l);
      }
    }
    const all = [...lines.values()];
    const rareLines = all.filter((l) => l.rare);
    const rare = rareLines.reduce((s, l) => s + l.total, 0);
    const rareCount = rareLines.reduce((s, l) => s + l.qty, 0);
    const num = (id: string) => Number(id.replace(/\D/g, ""));
    const shinyList = valuation.shinies.filter((s) => account === "all" || num(account) === s.account);
    const shiny = shinyList.reduce((s, p) => s + (p.gems ?? 0), 0);
    const shinyUnknown = shinyList.filter((p) => p.gems == null).length;
    const bySpecies = new Map<string, Line>();
    for (const p of shinyList) {
      if (p.gems == null) continue;
      const l = bySpecies.get(p.name) ?? { key: `s${p.name}`, name: p.name, qty: 0, unit: p.gems, total: 0, rare: false, shiny: true };
      l.qty += 1;
      l.total += p.gems;
      bySpecies.set(p.name, l);
    }
    const top = [...all, ...bySpecies.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    return { total: rare + shiny, rare, rareCount, shiny, shinyCount: shinyList.length, shinyUnknown, top, unpriced };
  }, [valuation, accounts, ids, account]);

  if (error && !valuation) {
    return <p className="card p-3 text-sm text-mute">{t(m.indisponivel, { e: error })}</p>;
  }
  if (!calc || !valuation) return <p className="card p-3 text-sm text-mute">{t(m.calculando)}</p>;

  const usd = gemsToUsd(calc.total, valuation);
  const totalRounded = Math.round(calc.total);
  const totalShort = fmtShort(totalRounded);
  const totalExact = fmtInt(totalRounded);
  const parts = [
    { label: `${t(m.itensRaros)}${calc.rareCount ? ` (${fmtInt(calc.rareCount)})` : ""}`, v: calc.rare },
    { label: `${t(m.shiny)}${calc.shinyCount ? ` (${calc.shinyCount})` : ""}`, v: calc.shiny },
  ];

  const detailsHiddenMobile = collapsible && !expanded;

  return (
    <section className="card space-y-3 p-3 sm:p-4" aria-label={t(m.aria)}>
      {collapsible && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-label={t(m.expandirValor)}
          onClick={() => setExpanded((v) => !v)}
          className="flex w-full items-center justify-between gap-2 text-left xl:hidden"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="label shrink-0">{t(m.valorEstimado)}</span>
            <span className="inline-flex items-center gap-1.5 font-display text-lg font-bold text-fg tnum" title={totalExact}>
              <Coin kind="gem" size={18} />
              {totalShort}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {usd != null && <span className="font-display text-sm font-semibold text-success tnum">≈ {fmtUsd(usd)}</span>}
            <ChevronDown className={`size-4 text-mute transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} aria-hidden />
          </span>
        </button>
      )}

      <div className={`${collapsible ? "hidden xl:flex" : "flex"} flex-wrap items-end justify-between gap-x-6 gap-y-1`}>
        <div>
          <p className="label">{t(m.valorEstimado)}</p>
          <p className="mt-1.5 flex items-center gap-2 font-display text-2xl font-bold tnum sm:text-3xl" title={totalExact}>
            <Coin kind="gem" size={28} />
            {totalShort}
          </p>
        </div>
        {usd != null && <p className="font-display text-lg font-semibold text-success tnum sm:text-xl">≈ {fmtUsd(usd)}</p>}
      </div>

      <div className={detailsHiddenMobile ? "hidden space-y-3 xl:block" : "space-y-3"}>
        <div className="grid grid-cols-2 gap-2 text-center">
          {parts.map((p) => (
            <div key={p.label} className="tile p-2">
              <p className="text-xs text-mute">{p.label}</p>
              <p className="tnum mt-0.5 inline-flex items-center justify-center gap-1 font-semibold" title={t(m.valorGemas)}>
                <Coin kind="gem" size={14} />
                {fmtShort(Math.round(p.v))}
              </p>
              {usd != null && valuation.usdPerGem ? <p className="tnum text-[11px] text-mute">{fmtUsd(p.v * valuation.usdPerGem)}</p> : null}
            </div>
          ))}
        </div>

        {calc.top.length > 0 && (
          <div>
            <p className="label mb-1.5">{t(m.maisValem)}</p>
            <ul className="divide-y divide-line">
              {calc.top.map((l) => (
                <li key={l.key} className="flex items-center gap-2.5 py-1.5 text-sm">
                  {l.shiny ? <span className="grid size-7 place-items-center text-lg">✨</span> : <ItemSprite icon={l.icon} size={28} alt="" />}
                  <span className="min-w-0 flex-1 truncate font-medium">{l.shiny ? t(m.shinySuf, { name: l.name }) : itemLabel(l.name)}</span>
                  <span className="tnum text-xs text-mute">
                    {fmtShort(l.qty)} × {fmtShort(Math.round(l.unit))}
                  </span>
                  <span className="inline-flex items-center gap-1 tnum font-semibold">
                    <Coin kind="gem" size={14} />
                    {fmtShort(Math.round(l.total))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs text-mute">
          {t(m.nota, { dias: valuation.days })}
          {calc.unpriced > 0 && t(m.semVenda, { n: calc.unpriced })}
          {calc.shinyUnknown > 0 && t(m.semPreco, { n: calc.shinyUnknown, calc: valuation.pending > 0 ? t(m.calculandoSuf) : "" })}
        </p>
      </div>
    </section>
  );
}
