import { useMemo } from "react";
import { AnimatedNumber, Coin } from "@/components/ui";
import { useAccountsMap } from "@/lib/telemetry";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  xph: { pt: "XP por hora", en: "XP per hour", es: "XP por hora" },
  goldh: { pt: "Gold por hora", en: "Gold per hour", es: "Oro por hora" },
  gold: { pt: "Gold no total", en: "Total gold", es: "Oro total" },
  gems: { pt: "Gemas no total", en: "Total gems", es: "Gemas totales" },
  totais: { pt: "Totais de todas as contas", en: "Totals for all accounts", es: "Totales de todas las cuentas" },
});

/**
 * Faixa de totais de todas as contas: uma régua só, números grandes na fonte de título.
 * É o elemento de maior peso da tela; o resto do painel fica quieto em volta dela.
 */
export function SummaryBar() {
  const tt = useT();
  const accounts = useAccountsMap();
  const t = useMemo(() => {
    const list = Object.values(accounts);
    const sum = (f: (a: (typeof list)[number]) => number) => list.reduce((s, a) => s + f(a), 0);
    return {
      xph: sum((a) => (a.status === "online" ? a.xpPerHour : 0)),
      goldh: sum((a) => (a.status === "online" ? a.goldPerHour : 0)),
      gold: sum((a) => a.gold),
      gems: sum((a) => a.gems),
    };
  }, [accounts]);

  const items = [
    { label: tt(m.xph), value: t.xph, prefix: "+", tone: "text-success", icon: null },
    { label: tt(m.goldh), value: t.goldh, prefix: "+", tone: "text-coin", icon: null },
    { label: tt(m.gold), value: t.gold, prefix: "", tone: "text-fg", icon: <Coin kind="gold" size={18} /> },
    { label: tt(m.gems), value: t.gems, prefix: "", tone: "text-fg", icon: <Coin kind="gem" size={18} /> },
  ];

  return (
    <section aria-label={tt(m.totais)} className="card grid grid-cols-2 overflow-hidden lg:grid-cols-4">
      {items.map((i, n) => (
        <div
          key={i.label}
          className={`flex flex-col gap-1.5 px-3 py-3 sm:px-5 sm:py-4 ${n % 2 === 1 ? "border-l border-line" : ""} ${n >= 2 ? "border-t border-line lg:border-t-0" : ""} ${n === 2 ? "lg:border-l" : ""}`}
        >
          <span className="flex items-center gap-1.5 text-xs font-medium text-mute sm:text-sm">
            {i.icon}
            {i.label}
          </span>
          <span className={`font-display text-2xl font-bold leading-none tracking-tight sm:text-[2.5rem] ${i.tone}`}>
            {i.prefix}
            <AnimatedNumber value={i.value} />
          </span>
        </div>
      ))}
    </section>
  );
}
