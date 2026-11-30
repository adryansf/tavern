import { Clock, Package, PawPrint } from "lucide-react";
import { useMemo } from "react";
import { ItemsView } from "@/components/ItemsView";
import { PokemonsView } from "@/components/PokemonsView";
import { Reveal } from "@/components/ui";
import { ValueCard } from "@/components/ValueCard";
import { msgs, useT, type Translate } from "@/lib/i18n";
import { usePref } from "@/lib/prefs";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtInt } from "@/lib/utils";
import { useValuation } from "@/lib/valuation";

const m = msgs({
  secao: { pt: "Seção do inventário", en: "Inventory section", es: "Sección del inventario" },
  itens: { pt: "Itens", en: "Items", es: "Ítems" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  todas: { pt: "Todas as contas", en: "All accounts", es: "Todas las cuentas" },
  agora: { pt: "agora há pouco", en: "just now", es: "hace un momento" },
  haMin: { pt: "há {n} min", en: "{n} min ago", es: "hace {n} min" },
  haH: { pt: "há {n} h", en: "{n} h ago", es: "hace {n} h" },
  haDias: { pt: "há {n} dias", en: "{n} days ago", es: "hace {n} días" },
  estadoOffline: { pt: "conta offline", en: "account offline", es: "cuenta offline" },
  estadoReconectando: { pt: "conta reconectando", en: "account reconnecting", es: "cuenta reconectando" },
  estadoPausada: { pt: "conta pausada", en: "account paused", es: "cuenta pausada" },
  estadoBloqueada: { pt: "conta bloqueada", en: "account blocked", es: "cuenta bloqueada" },
  estadoAtualizando: { pt: "atualizando dados", en: "updating data", es: "actualizando datos" },
  avisoUmaComTempo: {
    pt: "Dados de {when} · {estado} (valores salvos, podem estar desatualizados).",
    en: "Data from {when} · {estado} (saved values, may be outdated).",
    es: "Datos de {when} · {estado} (valores guardados, pueden estar desactualizados).",
  },
  avisoUmaSemTempo: {
    pt: "Dados salvos · {estado} (valores podem estar desatualizados).",
    en: "Saved data · {estado} (values may be outdated).",
    es: "Datos guardados · {estado} (los valores pueden estar desactualizados).",
  },
  avisoVariasComTempo: {
    pt: (v: { when: string; n: number; nicks: string }) =>
      `Dados de ${v.when} · ${v.n} ${v.n === 1 ? "conta" : "contas"} offline/pausada(s) (${v.nicks}).`,
    en: (v: { when: string; n: number; nicks: string }) =>
      `Data from ${v.when} · ${v.n} ${v.n === 1 ? "account" : "accounts"} offline/paused (${v.nicks}).`,
    es: (v: { when: string; n: number; nicks: string }) =>
      `Datos de ${v.when} · ${v.n} ${v.n === 1 ? "cuenta" : "cuentas"} offline/pausada(s) (${v.nicks}).`,
  },
  avisoVariasSemTempo: {
    pt: (v: { n: number; nicks: string }) =>
      `Dados salvos · ${v.n} ${v.n === 1 ? "conta" : "contas"} offline/pausada(s) (${v.nicks}).`,
    en: (v: { n: number; nicks: string }) =>
      `Saved data · ${v.n} ${v.n === 1 ? "account" : "accounts"} offline/paused (${v.nicks}).`,
    es: (v: { n: number; nicks: string }) =>
      `Datos guardados · ${v.n} ${v.n === 1 ? "cuenta" : "cuentas"} offline/pausada(s) (${v.nicks}).`,
  },
});

function fmtAgo(ms: number, t: Translate) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (min < 1) return t(m.agora);
  if (min < 60) return t(m.haMin, { n: min });
  const h = Math.round(min / 60);
  return h < 48 ? t(m.haH, { n: h }) : t(m.haDias, { n: Math.round(h / 24) });
}

/**
 * Inventário: abas Itens / Pokémon no topo e o conteúdo ocupando a largura; o valor estimado fica numa coluna
 * lateral fixa no desktop (em telas menores fica recolhido a uma linha expansível acima do conteúdo). O seletor de conta fica no cabeçalho do App.
 */
export function InventoryView({ account }: { account: string }) {
  const tl = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [sub, setSub] = usePref<"items" | "pokemons">("inventario.aba", ["items", "pokemons"], "items");
  const selected = account === "all" || ids.includes(account) ? account : "all";
  const val = useValuation();

  // Mesmas linhas únicas que ItemsView exibe (itens + pokébolas com qty > 0, sem somar duplicados entre contas).
  const itemCount = useMemo(() => {
    const keys = new Set<string>();
    for (const id of ids) {
      if (selected !== "all" && selected !== id) continue;
      const inv = accounts[id]?.inventory;
      if (!inv) continue;
      for (const b of inv.balls) if (b.qty > 0) keys.add(`b${b.id}`);
      for (const i of inv.items) if (i.qty > 0) keys.add(`i${i.id}`);
    }
    return keys.size;
  }, [ids, accounts, selected]);

  // Aviso quando alguma conta selecionada está offline/reconectando/pausada ou com dados salvos.
  const staleBanner = useMemo(() => {
    const targetIds = selected === "all" ? ids : [selected];
    const notLive = targetIds
      .map((id) => accounts[id])
      .filter((a): a is NonNullable<typeof a> => Boolean(a && (a.status !== "online" || a.stale)));
    if (notLive.length === 0) return null;

    const times = notLive.map((a) => a.staleAt).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
    const oldest = times.length ? Math.min(...times) : null;
    const when = oldest != null ? fmtAgo(oldest, tl) : null;

    if (selected !== "all" && notLive.length === 1) {
      const acc = notLive[0]!;
      const estado =
        acc.status === "online"
          ? tl(m.estadoAtualizando)
          : acc.status === "paused_cooldown"
            ? tl(m.estadoPausada)
            : acc.status === "blocked"
              ? tl(m.estadoBloqueada)
              : acc.state === "CONNECTING" || acc.state === "AUTHENTICATING"
                ? tl(m.estadoReconectando)
                : tl(m.estadoOffline);
      return when ? tl(m.avisoUmaComTempo, { when, estado }) : tl(m.avisoUmaSemTempo, { estado });
    }

    const nicks = notLive.map((a) => a.nick).join(", ");
    return when
      ? tl(m.avisoVariasComTempo, { when, n: notLive.length, nicks })
      : tl(m.avisoVariasSemTempo, { n: notLive.length, nicks });
  }, [selected, ids, accounts, tl]);

  return (
    <div className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      {staleBanner && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-well border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-medium text-warning xl:col-span-2"
        >
          <Clock className="size-3.5 shrink-0" aria-hidden />
          <span>{staleBanner}</span>
        </div>
      )}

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
              {t.n ? <span className="tnum font-sans text-xs font-normal text-mute">{fmtInt(t.n)}</span> : null}
            </button>
          ))}
        </div>
        <Reveal key={sub} index={0}>
          {sub === "items" ? <ItemsView account={selected} valuation={val.data} /> : <PokemonsView account={selected} valuation={val.data} />}
        </Reveal>
      </div>
      <aside className="order-first xl:sticky xl:top-4 xl:order-2">
        <ValueCard account={selected} valuation={val.data} error={val.error} collapsible />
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
