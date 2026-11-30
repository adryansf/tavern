import { motion } from "framer-motion";
import { Bot, Calculator, ChartLine, History, type LucideIcon, Package, Scale, Sparkles, Tags, Wallet } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { HistoryTab } from "./HistoryTab";
import { MineTab } from "./MineTab";
import { PokemonTab } from "./PokemonTab";
import { PricesTab } from "./PricesTab";
import { RulesTab } from "./RulesTab";
import { StatsTab } from "./StatsTab";
import { TabErrorBoundary } from "./TabErrorBoundary";
import { PriceTab } from "./PriceTab";
import { WorthTab } from "./WorthTab";
import { FeesTab } from "./CalcTab";
import { Reveal } from "@/components/ui";
import type { Listing } from "@/lib/market";
import { usePref } from "@/lib/prefs";
import { type MarketNav, MarketNavCtx, type MarketSection, SECTIONS } from "./nav";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

interface Sec {
  id: MarketSection;
  label: StrMsg;
  icon: LucideIcon;
  hint: StrMsg;
}
const m = msgs({
  secoes: { pt: "Seções do mercado", en: "Market sections", es: "Secciones del mercado" },
});
const GROUPS: { key: string; label: StrMsg; items: Sec[] }[] = [
  {
    key: "comprar",
    label: { pt: "Comprar", en: "Buy", es: "Comprar" },
    items: [
      { id: "items", label: { pt: "Itens", en: "Items", es: "Artículos" }, icon: Package, hint: { pt: "Menor preço de cada item agora, com a média de venda e o desconto.", en: "Lowest price of each item right now, with the average sale price and the discount.", es: "El precio más bajo de cada artículo ahora, con el promedio de venta y el descuento." } },
      { id: "pokemon", label: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" }, icon: Sparkles, hint: { pt: "A vitrine de Pokémon com todos os filtros do jogo: tipos, faixas, IVs por stat e mais.", en: "The Pokémon showcase with all the game's filters: types, ranges, IVs per stat and more.", es: "El escaparate de Pokémon con todos los filtros del juego: tipos, rangos, IVs por stat y más." } },
    ],
  },
  {
    key: "inteligencia",
    label: { pt: "Inteligência", en: "Insights", es: "Inteligencia" },
    items: [
      { id: "stats", label: { pt: "Análise", en: "Analysis", es: "Análisis" }, icon: ChartLine, hint: { pt: "O que mais vende, o que sobe e cai, a inflação por categoria e os horários de pico.", en: "What sells most, what goes up and down, inflation by category and peak hours.", es: "Lo que más se vende, lo que sube y baja, la inflación por categoría y las horas pico." } },
      { id: "price", label: { pt: "Precificar", en: "Pricing", es: "Tasar" }, icon: Tags, hint: { pt: "Quanto vale um Pokémon: tabela dos Shiny e vendas parecidas dos últimos 30 dias.", en: "What a Pokémon is worth: the shiny table and similar sales from the last 30 days.", es: "Cuánto vale un Pokémon: tabla de shiny y ventas parecidas de los últimos 30 días." } },
      { id: "worth", label: { pt: "Vale a pena?", en: "Worth it?", es: "¿Vale la pena?" }, icon: Scale, hint: { pt: "Compara o XP/h do seu Pokémon com um candidato da vitrine e dá uma nota de 0 a 10.", en: "Compares your Pokémon's XP/h with a candidate from the showcase and gives a score from 0 to 10.", es: "Compara el XP/h de tu Pokémon con un candidato del escaparate y da una nota de 0 a 10." } },
      { id: "fees", label: { pt: "Taxas", en: "Fees", es: "Comisiones" }, icon: Calculator, hint: { pt: "Quanto você recebe numa venda, quanto cobrar e o lucro de revender.", en: "How much you get from a sale, how much to charge and the profit from reselling.", es: "Cuánto recibes en una venta, cuánto cobrar y la ganancia de revender." } },
    ],
  },
  {
    key: "voce",
    label: { pt: "Você", en: "You", es: "Tú" },
    items: [
      { id: "sales", label: { pt: "Vendas", en: "Sales", es: "Ventas" }, icon: History, hint: { pt: "Histórico do servidor e o extrato das suas contas.", en: "Server history and your accounts' statements.", es: "Historial del servidor y el extracto de tus cuentas." } },
      { id: "auto", label: { pt: "Automação", en: "Automation", es: "Automatización" }, icon: Bot, hint: { pt: "Alertas nos canais e compras automáticas (sniper).", en: "Channel alerts and automatic purchases (sniper).", es: "Alertas en los canales y compras automáticas (sniper)." } },
      { id: "mine", label: { pt: "Minha conta", en: "My account", es: "Mi cuenta" }, icon: Wallet, hint: { pt: "Seus anúncios, a carteira de Gemas e o que vale vender agora.", en: "Your listings, your gem wallet and what's worth selling now.", es: "Tus anuncios, la cartera de gemas y lo que conviene vender ahora." } },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

/** Aba Mercado: cabeçalho com a navegação por seções (Comprar, Inteligência, Você) e o conteúdo da seção escolhida. */
export function MarketView() {
  const t = useT();
  const [sub, setSub] = usePref<MarketSection>("mercado.aba", SECTIONS, "items");
  const [listing, setListing] = useState<Listing | null>(null);
  const tabRefs = useRef<Partial<Record<MarketSection, HTMLButtonElement | null>>>({});
  useEffect(() => {
    tabRefs.current[sub]?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [sub]);
  const cur = ALL.find((s) => s.id === sub) ?? ALL[0];
  const nav = useMemo<MarketNav>(
    () => ({
      go: setSub,
      listing,
      openWith: (s, l) => {
        setListing(l);
        setSub(s);
      },
    }),
    [listing, setSub],
  );

  return (
    <MarketNavCtx.Provider value={nav}>
      <div className="mkt space-y-4 sm:space-y-5">
        <header className="card overflow-hidden">
          <p className="px-4 pb-2.5 pt-3 text-xs text-mute sm:px-5 sm:text-sm">{t(cur.hint)}</p>
          <nav className="flex gap-1 overflow-x-auto border-t border-line px-2 py-2 [scrollbar-width:none] sm:px-3" aria-label={t(m.secoes)}>
            {GROUPS.map((g, gi) => (
              <div key={g.key} className={`flex shrink-0 items-center gap-1 ${gi ? "ml-1 border-l border-line pl-2" : ""}`} role="group" aria-label={t(g.label)}>
                <span className="hidden px-1 text-[10px] font-bold uppercase tracking-wider text-mute/70 2xl:inline">{t(g.label)}</span>
                {g.items.map((s) => {
                  const on = s.id === sub;
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.id}
                      ref={(el) => {
                        tabRefs.current[s.id] = el;
                      }}
                      type="button"
                      onClick={() => setSub(s.id)}
                      aria-current={on ? "page" : undefined}
                      className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${on ? "text-fg" : "text-mute hover:bg-tile hover:text-fg"}`}
                    >
                      {on && <motion.span layoutId="mkt-nav-pill" className="absolute inset-0 rounded-full bg-raised ring-1 ring-brand/40" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                      <Icon className={`relative size-4 ${on ? "text-brand" : ""}`} aria-hidden />
                      <span className="relative">{t(s.label)}</span>
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
        </header>

        <Reveal key={sub} index={0}>
          <TabErrorBoundary tabKey={sub} onBackToItems={() => setSub("items")}>
            {sub === "items" && <PricesTab />}
            {sub === "pokemon" && <PokemonTab />}
            {sub === "stats" && <StatsTab />}
            {sub === "price" && <PriceTab />}
            {sub === "worth" && <WorthTab />}
            {sub === "fees" && <FeesTab />}
            {sub === "sales" && <HistoryTab />}
            {sub === "auto" && <RulesTab />}
            {sub === "mine" && <MineTab />}
          </TabErrorBoundary>
        </Reveal>
      </div>
    </MarketNavCtx.Provider>
  );
}
