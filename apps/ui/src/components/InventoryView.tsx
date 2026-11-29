import { Reveal } from "@/components/ui";
import { Package, PawPrint } from "lucide-react";
import { ItemsView } from "@/components/ItemsView";
import { PokemonsView } from "@/components/PokemonsView";
import { ValueCard } from "@/components/ValueCard";
import { useValuation } from "@/lib/valuation";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { usePref } from "@/lib/prefs";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  secao: { pt: "Seção do inventário", en: "Inventory section", es: "Sección del inventario" },
  itens: { pt: "Itens", en: "Items", es: "Ítems" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  todas: { pt: "Todas as contas", en: "All accounts", es: "Todas las cuentas" },
});

/**
 * Inventário: abas Itens / Pokémon no topo e o conteúdo ocupando a largura; o valor estimado fica numa coluna
 * lateral fixa no desktop (em telas menores vem antes do conteúdo). O seletor de conta fica no cabeçalho do App.
 */
export function InventoryView({ account }: { account: string }) {
  const tl = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [sub, setSub] = usePref<"items" | "pokemons">("inventario.aba", ["items", "pokemons"], "items");
  const selected = account === "all" || ids.includes(account) ? account : "all";
  const val = useValuation();
  const itemCount = ids
    .filter((id) => selected === "all" || selected === id)
    .reduce((s, id) => s + (accounts[id]?.inventory?.items.filter((i) => i.qty > 0).length ?? 0), 0);

  return (
    <div className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      <div className="min-w-0 space-y-3 sm:space-y-4 xl:order-1">
        <div className="flex items-center gap-1 rounded-well bg-surface p-1" role="tablist" aria-label={tl(m.secao)}>
          {(
            [
              { id: "items", label: m.itens, Icon: Package, n: itemCount },
              { id: "pokemons", label: m.pokemon, Icon: PawPrint, n: null },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={sub === t.id}
              onClick={() => setSub(t.id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 font-display text-sm font-bold transition-colors sm:flex-none sm:px-5 ${
                sub === t.id ? "bg-raised text-fg" : "text-mute hover:text-fg"
              }`}
            >
              <t.Icon size={16} />
              {tl(t.label)}
              {t.n ? <span className="tnum font-sans text-xs font-normal text-mute">{t.n}</span> : null}
            </button>
          ))}
        </div>
        <Reveal key={sub} index={0}>
          {sub === "items" ? <ItemsView account={selected} valuation={val.data} /> : <PokemonsView account={selected} valuation={val.data} />}
        </Reveal>
      </div>
      <aside className="order-first xl:sticky xl:top-4 xl:order-2">
        <ValueCard account={selected} valuation={val.data} error={val.error} />
      </aside>
    </div>
  );
}

export function AccountSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  return (
    <label className="flex items-center gap-2">
      <span className="hidden text-sm font-semibold text-mute sm:inline">{t(m.conta)}</span>
      <select className="field max-w-[44vw] sm:max-w-none" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="all">{t(m.todas)}</option>
        {ids.map((id) => (
          <option key={id} value={id}>
            {accounts[id]?.nick ?? id}
          </option>
        ))}
      </select>
    </label>
  );
}
