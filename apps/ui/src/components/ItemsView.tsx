import { AnimatePresence, motion } from "framer-motion";
import { Store, Users, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { SellDialog } from "@/components/SellDialog";
import { ItemSprite } from "@/components/Sprites";
import { AnimatedNumber, Coin } from "@/components/ui";
import { useEscape } from "@/lib/escape";
import { msgs, useT, type StrMsg } from "@/lib/i18n";
import { useItemLabel } from "@/lib/lang";
import { usePref } from "@/lib/prefs";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { fmtShort } from "@/lib/utils";
import type { Valuation } from "@/lib/valuation";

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
  anunciarCurto: { pt: "Anunciar", en: "List", es: "Anunciar" },
  total: { pt: "Total", en: "Total", es: "Total" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  buscar: { pt: "Buscar item", en: "Search item", es: "Buscar ítem" },
  ordenar: { pt: "Ordenar", en: "Sort", es: "Ordenar" },
  ordQtd: { pt: "Quantidade", en: "Quantity", es: "Cantidad" },
  ordValor: { pt: "Valor estimado", en: "Estimated value", es: "Valor estimado" },
  ordNome: { pt: "Nome (A–Z)", en: "Name (A–Z)", es: "Nombre (A–Z)" },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  raros: { pt: "★ Raros", en: "★ Rare", es: "★ Raros" },
  escolhaConta: {
    pt: "Para anunciar um item que várias contas têm, escolha a conta no topo.",
    en: "To list an item that several accounts have, pick the account at the top.",
    es: "Para anunciar un ítem que tienen varias cuentas, elige la cuenta arriba.",
  },
  semDados: {
    pt: "Sem dados de inventário ainda. Aguarde a conta conectar para carregar os itens.",
    en: "No inventory data yet. Wait for the account to connect to load items.",
    es: "Aún no hay datos de inventario. Espera a que la cuenta se conecte para cargar los ítems.",
  },
  inventarioVazio: {
    pt: "Nenhum item no inventário.",
    en: "No items in the inventory.",
    es: "Ningún ítem en el inventario.",
  },
  nenhum: { pt: "Nenhum item com esses filtros.", en: "No items match these filters.", es: "Ningún ítem con esos filtros." },
});

type Group = "potions" | "balls" | "stones" | "others";
type ItemSort = "qty" | "value" | "name";

const GROUPS: { id: Group; label: StrMsg }[] = [
  { id: "potions", label: { pt: "Poções", en: "Potions", es: "Pociones" } },
  { id: "balls", label: { pt: "Pokébolas", en: "Poké Balls", es: "Poké Balls" } },
  { id: "stones", label: { pt: "Pedras", en: "Stones", es: "Piedras" } },
  { id: "others", label: { pt: "Outros", en: "Others", es: "Otros" } },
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
 * - Item em várias contas: passar o mouse ou tocar abre um popover fora do card com o detalhamento legível por conta.
 * - Item em uma conta só: o nome da conta aparece em linha própria sem ser coberto pelo botão de anunciar.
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
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const ref = useRef<HTMLLIElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef(0);
  const lastPointer = useRef("mouse");
  const open = multi && (hover || pinned);

  const closeAll = useCallback(() => {
    setPinned(false);
    setHover(false);
  }, []);

  useEscape(closeAll, open);

  // Toque/clique fora do bloco e do popover fecha o detalhe fixado.
  useEffect(() => {
    if (!pinned) return;
    const on = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !popRef.current?.contains(target)) {
        setPinned(false);
      }
    };
    document.addEventListener("pointerdown", on, true);
    return () => document.removeEventListener("pointerdown", on, true);
  }, [pinned]);

  useEffect(() => () => window.clearTimeout(leaveTimer.current), []);

  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const place = () => {
      if (!ref.current) return;
      const r = ref.current.getBoundingClientRect();
      const popW = Math.min(264, window.innerWidth - 16);
      const popH = popRef.current?.offsetHeight ?? 140;
      const left = Math.max(8, Math.min(r.left + r.width / 2 - popW / 2, window.innerWidth - popW - 8));
      const fitsBelow = r.bottom + 6 + popH <= window.innerHeight - 8;
      const top = fitsBelow ? r.bottom + 6 : Math.max(8, r.top - 6 - popH);
      setPos({ left, top });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, row.per.length]);

  const sorted = useMemo(() => [...row.per].sort((a, b) => b.qty - a.qty), [row.per]);

  const enterHover = () => {
    window.clearTimeout(leaveTimer.current);
    setHover(true);
  };
  const scheduleLeave = () => {
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => setHover(false), 120);
  };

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
      onPointerEnter={(e) => e.pointerType === "mouse" && multi && enterHover()}
      onPointerLeave={() => multi && scheduleLeave()}
      onClick={() => multi && setPinned((p) => !p)}
      onKeyDown={(e) => multi && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPinned((p) => !p))}
      role={multi ? "button" : undefined}
      tabIndex={multi ? 0 : undefined}
      aria-expanded={multi ? open : undefined}
      aria-label={multi ? t(m.verPorConta, { nome: row.name }) : undefined}
      className={`tile group relative flex min-h-[118px] select-none flex-col items-center justify-between px-2 py-2.5 text-center sm:min-h-[144px] sm:px-2.5 sm:py-3 ${
        multi ? "cursor-pointer" : ""
      } ${open ? "!border-brand" : ""} transition-colors hover:bg-raised`}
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

      <div className="flex w-full flex-1 flex-col items-center justify-center">
        <div className="flex size-10 items-center justify-center sm:size-12">
          <ItemSprite icon={row.icon} size={34} alt={row.name} />
        </div>
        <div className="mt-1.5 line-clamp-2 min-h-[2rem] break-words text-xs font-medium leading-tight text-mute sm:mt-2 sm:min-h-[2.4rem] sm:text-sm">
          {row.name}
        </div>
        <div className="tnum font-display text-lg font-bold leading-none tracking-tight sm:text-2xl" title={t(m.quantidade)}>
          <span className="mr-0.5 font-sans text-sm font-semibold text-mute sm:text-base">×</span>
          <AnimatedNumber value={row.qty} format={fmtShort} />
        </div>
        {row.unit ? (
          <div
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-mute tnum sm:text-xs"
            title={t(m.gemasCada, { n: fmtShort(Math.round(row.unit)), total: fmtShort(Math.round(row.qty * row.unit)) })}
          >
            ≈ <Coin kind="gem" size={12} />
            {fmtShort(Math.round(row.qty * row.unit))}
          </div>
        ) : null}
      </div>

      {(single || onSell) && (
        <div className={`mt-1.5 flex w-full items-center gap-1 ${single ? "justify-between" : "justify-center"}`}>
          {single && <span className="min-w-0 flex-1 truncate text-left text-[11px] font-medium text-mute sm:text-xs">{single.nick}</span>}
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
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-surface px-2 text-[11px] font-medium text-mute transition-colors hover:bg-void hover:text-brand"
            >
              <Store size={12} aria-hidden />
              {!single && <span>{t(m.anunciarCurto)}</span>}
            </button>
          )}
        </div>
      )}

      {open &&
        createPortal(
          <AnimatePresence>
            <motion.div
              ref={popRef}
              key="detail"
              role="dialog"
              aria-label={t(m.verPorConta, { nome: row.name })}
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
              transition={{ duration: 0.16, ease: EASE }}
              onPointerEnter={enterHover}
              onPointerLeave={scheduleLeave}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              style={{
                position: "fixed",
                top: pos?.top ?? -9999,
                left: pos?.left ?? -9999,
                width: "min(264px, calc(100vw - 16px))",
              }}
              className="dialog z-50 space-y-1.5 border-brand/60 p-3 text-left"
            >
              <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                <span className="min-w-0 truncate text-xs font-semibold text-fg">{row.name}</span>
                {pinned && (
                  <button
                    type="button"
                    onClick={closeAll}
                    aria-label={t(m.fechar)}
                    className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-mute hover:bg-raised hover:text-fg"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                )}
              </div>
              <div className="space-y-1">
                {sorted.map((p) => (
                  <div key={p.id} className="flex items-baseline justify-between gap-3 text-xs sm:text-sm">
                    <span className="min-w-0 flex-1 truncate text-fg/90">{p.nick}</span>
                    <span className="tnum shrink-0 font-semibold">{fmtShort(p.qty)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between gap-3 border-t border-line pt-1.5 text-xs font-semibold text-fg sm:text-sm">
                <span>{t(m.total)}</span>
                <span className="tnum">{fmtShort(row.qty)}</span>
              </div>
            </motion.div>
          </AnimatePresence>,
          document.body,
        )}
    </motion.li>
  );
}

/** Itens (e pokébolas) de uma conta ou de todas juntas, com sprites, filtros, ordenação e detalhe por conta. */
export function ItemsView({ account, valuation }: { account: string; valuation?: Valuation | null }) {
  const tl = useT();
  const accounts = useAccountsMap();
  const ids = useAccountIds();
  const L = useItemLabel();
  const [query, setQuery] = useState("");
  const [onlyRare, setOnlyRare] = useState(false);
  const [group, setGroup] = usePref<Group | "all">("itens.grupo", ["all", "potions", "balls", "stones", "others"], "all");
  const [sort, setSort] = usePref<ItemSort>("itens.ordem", ["qty", "value", "name"], "qty");

  const hasAnyInventory = useMemo(
    () => ids.some((id) => (account === "all" || account === id) && Boolean(accounts[id]?.inventory)),
    [ids, accounts, account],
  );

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
      .sort((a, b) => {
        if (sort === "value") {
          const av = (a.unit ?? 0) * a.qty;
          const bv = (b.unit ?? 0) * b.qty;
          return bv - av || b.qty - a.qty;
        }
        if (sort === "name") return a.name.localeCompare(b.name);
        return b.qty - a.qty;
      });
  }, [rows, query, onlyRare, group, sort]);

  const showAccounts = account === "all";
  const showMultiSellHint = showAccounts && shown.some((r) => r.key.startsWith("i") && r.per.length > 1);
  const [selling, setSelling] = useState<{ account: string; row: Row; qty: number } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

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
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
          <input
            type="search"
            aria-label={tl(m.buscar)}
            className="field min-w-0 flex-1 sm:w-56 sm:flex-none"
            placeholder={tl(m.buscar)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="field w-auto shrink-0"
            value={sort}
            onChange={(e) => setSort(e.target.value as ItemSort)}
            aria-label={tl(m.ordenar)}
          >
            <option value="qty">{tl(m.ordQtd)}</option>
            <option value="value">{tl(m.ordValor)}</option>
            <option value="name">{tl(m.ordNome)}</option>
          </select>
        </div>
        <div className="-mx-0.5 flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto px-0.5 pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <button className="btn shrink-0" data-active={!onlyRare && group === "all"} onClick={() => { setOnlyRare(false); setGroup("all"); }}>
            {tl(m.todos)}
          </button>
          {GROUPS.map((g) => (
            <button key={g.id} className="btn shrink-0" data-active={!onlyRare && group === g.id} onClick={() => { setOnlyRare(false); setGroup(g.id); }}>
              {tl(g.label)}
            </button>
          ))}
          <button className="btn shrink-0" data-active={onlyRare} aria-pressed={onlyRare} onClick={() => setOnlyRare((v) => !v)}>
            {tl(m.raros)}
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="mt-2 text-sm text-success">
          {notice}
        </p>
      )}
      {showMultiSellHint && <p className="mt-2 text-xs text-mute">{tl(m.escolhaConta)}</p>}

      <div className="mt-3 border-t border-line pt-3 sm:mt-4 sm:pt-4">
        {!hasAnyInventory ? (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-10 text-center text-sm text-mute">
            {tl(m.semDados)}
          </motion.p>
        ) : rows.length === 0 ? (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-10 text-center text-sm text-mute">
            {tl(m.inventarioVazio)}
          </motion.p>
        ) : shown.length === 0 ? (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="py-10 text-center text-mute">
            {tl(m.nenhum)}
          </motion.p>
        ) : (
          <ul className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-3 sm:grid-cols-4 sm:gap-3 lg:grid-cols-5 2xl:grid-cols-6">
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
