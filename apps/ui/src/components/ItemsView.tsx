import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Store, Users } from "lucide-react";
import { SellDialog } from "@/components/SellDialog";
import { ItemSprite } from "@/components/Sprites";
import { AnimatedNumber, Coin } from "@/components/ui";
import type { Valuation } from "@/lib/valuation";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { useItemLabel } from "@/lib/lang";
import { fmtShort } from "@/lib/utils";
import { usePref } from "@/lib/prefs";
import { msgs, useT, type StrMsg } from "@/lib/i18n";

const m = msgs({
  verPorConta: { pt: "{nome}: ver quantidade por conta", en: "{nome}: see quantity per account", es: "{nome}: ver cantidad por cuenta" },
  raro: { pt: "Item raro", en: "Rare item", es: "Ítem raro" },
  gemasCada: {
    pt: "Valor total estimado: {total} Gemas ({n} cada, média de 7 dias)",
    en: "Estimated total value: {total} Gems ({n} each, 7-day average)",
    es: "Valor total estimado: {total} Gemas ({n} cada uno, promedio de 7 días)",
  },
  emContas: { pt: "Em {n} contas", en: "In {n} accounts", es: "En {n} cuentas" },
  quantidade: { pt: "Quantidade", en: "Quantity", es: "Cantidad" },
  anunciar: { pt: "Anunciar {nome} no mercado", en: "List {nome} on the market", es: "Anunciar {nome} en el mercado" },
  total: { pt: "Total", en: "Total", es: "Total" },
  buscar: { pt: "Buscar item", en: "Search item", es: "Buscar ítem" },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  raros: { pt: "★ Raros", en: "★ Rare", es: "★ Raros" },
  escolhaConta: {
    pt: "Para anunciar um item que várias contas têm, escolha a conta no topo.",
    en: "To list an item that several accounts have, pick the account at the top.",
    es: "Para anunciar un ítem que tienen varias cuentas, elige la cuenta arriba.",
  },
  nenhum: { pt: "Nenhum item com esses filtros.", en: "No items match these filters.", es: "Ningún ítem con esos filtros." },
});

type Group = "potions" | "balls" | "stones" | "others";
const GROUPS: { id: Group; label: StrMsg }[] = [
  { id: "potions", label: { pt: "Potions", en: "Potions", es: "Pociones" } },
  { id: "balls", label: { pt: "Balls", en: "Balls", es: "Balls" } },
  { id: "stones", label: { pt: "Stones", en: "Stones", es: "Piedras" } },
];

const EASE = [0.22, 1, 0.36, 1] as const;

const groupOf = (category: string): Group =>
  category === "ball" ? "balls" : category === "heal" || category === "revive" ? "potions" : category === "stone" ? "stones" : "others";

interface PerAccount {
  id: string;
  nick: string;
  qty: number;
}
interface Row {
  key: string;
  name: string;
  group: Group;
  rare: boolean;
  icon?: string | null;
  qty: number;
  unit?: number;
  per: PerAccount[];
}

/**
 * Item do inventário.
 * - Item em várias contas: passar o mouse (ou tocar, no celular) vira o bloco numa lista com a quantidade de cada conta.
 * - Item em uma conta só: o nome da conta aparece embaixo da quantidade.
 */
function ItemTile({
  row,
  showAccounts,
  index,
  settled,
  onSell,
}: {
  row: Row;
  showAccounts: boolean;
  index: number;
  settled: boolean;
  onSell?: () => void;
}) {
  const t = useT();
  const multi = showAccounts && row.per.length > 1;
  const single = showAccounts && row.per.length === 1 ? row.per[0] : null;
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const ref = useRef<HTMLLIElement>(null);
  const lastPointer = useRef("mouse");
  const open = multi && (hover || pinned);

  // Toque fora do bloco fecha a lista fixada.
  useEffect(() => {
    if (!pinned) return;
    const on = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setPinned(false);
    };
    document.addEventListener("pointerdown", on);
    return () => document.removeEventListener("pointerdown", on);
  }, [pinned]);

  const sorted = useMemo(() => [...row.per].sort((a, b) => b.qty - a.qty), [row.per]);

  return (
    <motion.li
      ref={ref}
      layout={settled ? "position" : false}
      initial={{ opacity: 0, y: 14, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.15 } }}
      transition={{ duration: 0.25, ease: EASE, delay: Math.min(index, 18) * 0.01 }}
      whileTap={multi ? { scale: 0.97 } : undefined}
      onPointerDown={(e) => (lastPointer.current = e.pointerType)}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
      onPointerLeave={() => setHover(false)}
      onClick={() => multi && lastPointer.current !== "mouse" && setPinned((p) => !p)}
      onKeyDown={(e) => multi && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPinned((p) => !p))}
      role={multi ? "button" : undefined}
      tabIndex={multi ? 0 : undefined}
      aria-expanded={multi ? open : undefined}
      aria-label={multi ? t(m.verPorConta, { nome: row.name }) : undefined}
      className={`tile group relative flex min-h-[104px] select-none flex-col items-center justify-center px-1.5 py-2 text-center sm:min-h-[132px] sm:px-2 sm:py-3 ${
        multi ? "cursor-pointer" : ""
      } ${open ? "z-20 !border-brand" : ""} transition-colors hover:bg-raised`}
    >
      {row.rare && (
        <span className="absolute right-1.5 top-1 text-xs text-warning sm:text-sm" title={t(m.raro)}>
          ★
        </span>
      )}
      {multi && (
        <span
          title={t(m.emContas, { n: row.per.length })}
          className="tnum absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-surface px-1.5 text-[10px] font-medium leading-4 text-mute sm:text-[11px]"
        >
          <Users className="size-2.5 sm:size-3" aria-hidden />
          {row.per.length}
        </span>
      )}

      <div className="flex size-10 items-center justify-center sm:size-12">
        <ItemSprite icon={row.icon} size={34} alt={row.name} />
      </div>
      <div className="mt-1.5 line-clamp-2 min-h-[2rem] break-words text-xs font-medium leading-tight text-mute sm:mt-2 sm:min-h-[2.5rem] sm:text-sm">
        {row.name}
      </div>
      <div className="tnum font-display text-lg font-bold leading-none tracking-tight sm:text-2xl" title={t(m.quantidade)}>
        <span className="mr-0.5 font-sans text-sm font-semibold text-mute sm:text-base">×</span>
        <AnimatedNumber value={row.qty} format={fmtShort} />
      </div>
      {row.unit ? (
        <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-mute tnum sm:text-xs" title={t(m.gemasCada, { n: fmtShort(Math.round(row.unit)), total: fmtShort(Math.round(row.qty * row.unit)) })}>
          ≈ <Coin kind="gem" size={12} />
          {fmtShort(Math.round(row.qty * row.unit))}
        </div>
      ) : null}
      {single && <div className="mt-1 max-w-full truncate text-[11px] font-medium text-mute sm:text-sm">{single.nick}</div>}
      {onSell && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSell();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          title={t(m.anunciar, { nome: row.name })}
          aria-label={t(m.anunciar, { nome: row.name })}
          className="absolute bottom-1 right-1 grid size-6 place-items-center rounded-full bg-surface text-mute opacity-0 transition-opacity hover:text-brand focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <Store size={12} />
        </button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            key="detail"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
            transition={{ duration: 0.2, ease: EASE }}
            className="absolute inset-x-0 top-0 z-10 flex min-h-full flex-col justify-center gap-0.5 rounded-well border border-brand bg-raised px-1.5 py-1.5 text-left shadow-xl sm:gap-1 sm:px-3"
          >
            <div className="hidden truncate text-xs font-medium text-mute sm:block">{row.name}</div>
            {sorted.map((p, i) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.04 + i * 0.04, duration: 0.2, ease: EASE }}
                className="flex items-baseline justify-between gap-1 text-[11px] sm:gap-2 sm:text-sm"
              >
                <span className="min-w-0 truncate text-fg/90">{p.nick}</span>
                <span className="tnum shrink-0 font-semibold">{fmtShort(p.qty)}</span>
              </motion.div>
            ))}
            <div className="mt-0.5 flex justify-between gap-1 border-t border-line pt-0.5 text-[11px] font-semibold text-fg sm:gap-2 sm:text-sm">
              <span>{t(m.total)}</span>
              <span className="tnum">{fmtShort(row.qty)}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

/** Itens (e balls) de uma conta ou de todas juntas, com sprites, filtros e detalhe por conta. */
export function ItemsView({ account, valuation }: { account: string; valuation?: Valuation | null }) {
  const tl = useT();
  const accounts = useAccountsMap();
  const ids = useAccountIds();
  const L = useItemLabel();
  const [query, setQuery] = useState("");
  const [onlyRare, setOnlyRare] = useState(false);
  const [group, setGroup] = usePref<Group | "all">("itens.grupo", ["all", "potions", "balls", "stones", "others"], "all");

  const rows = useMemo(() => {
    const map = new Map<string, Row>();
    const add = (key: string, name: string, g: Group, rare: boolean, icon: string | null | undefined, qty: number, accId: string) => {
      const r = map.get(key) ?? { key, name, group: g, rare, icon, qty: 0, per: [] };
      r.qty += qty;
      r.per.push({ id: accId, nick: accounts[accId]?.nick ?? accId, qty });
      map.set(key, r);
    };
    for (const id of ids) {
      if (account !== "all" && account !== id) continue;
      const a = accounts[id];
      if (!a?.inventory) continue;
      for (const b of a.inventory.balls) if (b.qty > 0) add(`b${b.id}`, b.name, "balls", false, b.icon, b.qty, id);
      for (const i of a.inventory.items)
        if (i.qty > 0) add(`i${i.id}`, L(i.name, i.id), groupOf(i.category ?? "loot"), !!i.rare, i.icon, i.qty, id);
    }
    for (const r of map.values()) if (r.key.startsWith("i")) r.unit = r.rare ? valuation?.items[r.key.slice(1)]?.gems : undefined;
    return [...map.values()];
  }, [accounts, ids, account, valuation, L]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows
      .filter((r) => (onlyRare ? r.rare : group === "all" || r.group === group) && (!q || r.name.toLowerCase().includes(q)))
      .sort((a, b) => b.qty - a.qty);
  }, [rows, query, onlyRare, group]);

  const showAccounts = account === "all";
  const [selling, setSelling] = useState<{ account: string; row: Row; qty: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** Só itens (não balls) e só quando dá para saber de qual conta sai: conta escolhida, ou item que só uma conta tem. */
  const sellFor = (r: Row) => {
    if (!r.key.startsWith("i")) return undefined;
    const from = account !== "all" ? r.per.find((p) => p.id === account) : r.per.length === 1 ? r.per[0] : null;
    if (!from || accounts[from.id]?.status !== "online") return undefined;
    return () => setSelling({ account: from.id, row: r, qty: from.qty });
  };
  // Reordenar com animação só depois da entrada: durante ela o layout lia a posição errada e os cards caíam do topo.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), 900);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="card p-3 sm:p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input className="field w-full sm:w-64" placeholder={tl(m.buscar)} value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="-mx-0.5 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-0.5 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <button className="btn shrink-0" data-active={!onlyRare && group === "all"} onClick={() => { setOnlyRare(false); setGroup("all"); }}>
            {tl(m.todos)}
          </button>
          {GROUPS.map((g) => (
            <button key={g.id} className="btn shrink-0" data-active={!onlyRare && group === g.id} onClick={() => { setOnlyRare(false); setGroup(g.id); }}>
              {tl(g.label)}
            </button>
          ))}
          <button className="btn shrink-0" data-active={onlyRare} onClick={() => setOnlyRare((v) => !v)}>
            {tl(m.raros)}
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="mt-2 text-sm text-success">
          {notice}
        </p>
      )}
      {account === "all" && <p className="mt-2 text-xs text-mute">{tl(m.escolhaConta)}</p>}

      <div className="mt-3 border-t border-line pt-3 sm:mt-4 sm:pt-4">
        {shown.length === 0 ? (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-10 text-center text-mute">
            {tl(m.nenhum)}
          </motion.p>
        ) : (
          <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-3 md:grid-cols-5 xl:grid-cols-7">
            <AnimatePresence mode="popLayout" initial>
              {shown.map((r, i) => (
                <ItemTile key={r.key} row={r} showAccounts={showAccounts} index={i} settled={settled} onSell={sellFor(r)} />
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
      <SellDialog
        open={!!selling}
        account={selling?.account ?? ""}
        target={selling ? { kind: "item", item: { id: Number(selling.row.key.slice(1)), name: selling.row.name, icon: selling.row.icon, qty: selling.qty } } : null}
        onClose={() => setSelling(null)}
        onDone={(t) => setNotice(t)}
      />
    </div>
  );
}
