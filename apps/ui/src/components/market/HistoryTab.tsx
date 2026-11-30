import { PokemonSelos } from "@/components/PokemonSelos";
import { sheetTrigger, useSheet } from "@/lib/sheet";
import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { ItemSprite, PokemonSprite, ShinyMark, lookOf } from "@/components/Sprites";
import { type Moeda, type TapeRow, marketApi } from "@/lib/market";
import { fmtInt } from "@/lib/utils";
import { useItemLabel } from "@/lib/lang";
import { AccountPicker, ErrorBox, Loading, Money, Pager, Seg, dayHeading, fmtTime, useAsync } from "./shared";
import { usePref } from "@/lib/prefs";
import { type StrMsg, msgs, tr, useLocale, useT } from "@/lib/i18n";

const m = msgs({
  vendaAnterior: { pt: "Venda anterior: {v} {moeda}", en: "Previous sale: {v} {moeda}", es: "Venta anterior: {v} {moeda}" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  deposito: { pt: "Depósito de Gemas", en: "Gem deposit", es: "Depósito de gemas" },
  saque: { pt: "Saque de Gemas", en: "Gem withdrawal", es: "Retiro de gemas" },
  para: { pt: "para {v}", en: "to {v}", es: "para {v}" },
  de: { pt: "de {v}", en: "from {v}", es: "de {v}" },
  abrirFicha: { pt: "Abrir a ficha de {v}", en: "Open {v}'s sheet", es: "Abrir la ficha de {v}" },
  pokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  item: { pt: "Item", en: "Item", es: "Artículo" },
  qualHistorico: { pt: "Qual histórico", en: "Which history", es: "Qué historial" },
  servidor: { pt: "Servidor", en: "Server", es: "Servidor" },
  minhasVendas: { pt: "Minhas vendas", en: "My sales", es: "Mis ventas" },
  minhasCompras: { pt: "Minhas compras", en: "My purchases", es: "Mis compras" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  moeda: { pt: "Moeda", en: "Currency", es: "Moneda" },
  goldEGemas: { pt: "Gold e Gemas", en: "Gold and gems", es: "Oro y gemas" },
  soGold: { pt: "Só Gold", en: "Gold only", es: "Solo oro" },
  soGemas: { pt: "Só Gemas", en: "Gems only", es: "Solo gemas" },
  nomeItem: { pt: "Nome do item", en: "Item name", es: "Nombre del artículo" },
  nomePokemon: { pt: "Nome do Pokémon", en: "Pokémon name", es: "Nombre del Pokémon" },
  nomeAmbos: { pt: "Nome do item ou Pokémon", en: "Item or Pokémon name", es: "Nombre del artículo o Pokémon" },
  buscarNome: { pt: "Buscar pelo nome", en: "Search by name", es: "Buscar por nombre" },
  limparBusca: { pt: "Limpar a busca", en: "Clear search", es: "Limpiar la búsqueda" },
  buscar: { pt: "Buscar", en: "Search", es: "Buscar" },
  hintGlobalBusca: {
    pt: "As vendas mais recentes de todo o servidor. Digite um nome e escolha na lista para ver só as vendas dele. ▲/▼ compara com a venda anterior do mesmo item.",
    en: "The latest sales across the whole server. Type a name and pick it from the list to see only its sales. ▲/▼ compares with the previous sale of the same item.",
    es: "Las ventas más recientes de todo el servidor. Escribe un nombre y elígelo en la lista para ver solo sus ventas. ▲/▼ compara con la venta anterior del mismo artículo.",
  },
  hintGlobal: {
    pt: "As vendas mais recentes de todo o servidor. Use como referência de preço. ▲/▼ compara com a venda anterior do mesmo item.",
    en: "The latest sales across the whole server. Use them as a price reference. ▲/▼ compares with the previous sale of the same item.",
    es: "Las ventas más recientes de todo el servidor. Úsalas como referencia de precio. ▲/▼ compara con la venta anterior del mismo artículo.",
  },
  hintVendas: { pt: "O que a conta escolhida vendeu.", en: "What the chosen account sold.", es: "Lo que vendió la cuenta elegida." },
  hintCompras: { pt: "O que a conta escolhida comprou.", en: "What the chosen account bought.", es: "Lo que compró la cuenta elegida." },
  nenhuma: { pt: "Nenhuma venda com esses filtros.", en: "No sales match these filters.", es: "Ninguna venta con esos filtros." },
  falhaHistorico: { pt: "Não foi possível ler o histórico de vendas.", en: "Couldn't read sales history.", es: "No se pudo leer el historial de ventas." },
});

type Mode = "global" | "vendas" | "compras";
const TIPOS: { id: string; label: StrMsg }[] = [
  { id: "", label: { pt: "Tudo", en: "All", es: "Todo" } },
  { id: "item", label: { pt: "Só itens", en: "Items only", es: "Solo artículos" } },
  { id: "pokemon", label: { pt: "Só Pokémon", en: "Pokémon only", es: "Solo Pokémon" } },
  { id: "deposito", label: { pt: "Depósitos de Gemas", en: "Gem deposits", es: "Depósitos de gemas" } },
  { id: "saque", label: { pt: "Saques de Gemas", en: "Gem withdrawals", es: "Retiros de gemas" } },
];

/** ▲/▼ contra a venda anterior do mesmo item. */
function Variation({ row }: { row: TapeRow }) {
  const t = useT();
  const loc = useLocale();
  const before = Number(row.anterior);
  if (row.anterior == null || !(before > 0) || row.bruto == null) return null;
  const pct = ((row.bruto - before) / before) * 100;
  if (Math.abs(pct) < 0.05) return null;
  return (
    <span className={`tnum text-xs font-bold ${pct > 0 ? "text-success" : "text-danger"}`} title={t(m.vendaAnterior, { v: fmtInt(before), moeda: row.moeda === "orb" ? t(m.gemas) : t(m.gold) })}>
      {pct > 0 ? "▲ +" : "▼ −"}
      {Math.abs(pct).toLocaleString(loc, { maximumFractionDigits: 0 })}%
    </span>
  );
}

function Row({ r, mode }: { r: TapeRow; mode: Mode }) {
  const t = useT();
  const loc = useLocale();
  const L = useItemLabel();
  const openSheet = useSheet();
  const when = r.em ? fmtTime(r.em) : "";
  if (r.tipo === "deposito" || r.tipo === "saque") {
    return (
      <li className="flex items-center gap-3 px-3 py-2.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-tile text-lg text-mute">{r.tipo === "deposito" ? "⬇" : "⬆"}</span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{r.tipo === "deposito" ? t(m.deposito) : t(m.saque)}</p>
          <p className="text-xs text-mute">
            {when} {r.rede ? `· ${r.rede}` : ""} {r.status && r.status !== "confirmado" ? `· ${r.status}` : ""}
          </p>
        </div>
        <span className="tnum font-semibold text-success">US$ {r.usdt?.toLocaleString(loc, { maximumFractionDigits: 2 })}</span>
      </li>
    );
  }
  const f = r.ficha;
  const canOpen = r.tipo === "pokemon" && !!f && (!!f.stats || !!f.ivs);
  const who = mode === "vendas" ? t(m.para, { v: r.comprador ?? "?" }) : mode === "compras" ? t(m.de, { v: r.vendedor ?? "?" }) : `${r.vendedor ?? "?"} → ${r.comprador ?? "?"}`;
  return (
    <li className="flex items-center gap-3 px-3 py-2.5">
      <div
        className={`flex min-w-0 flex-1 items-center gap-3 ${canOpen ? "-m-1 cursor-pointer rounded-lg p-1 transition-colors hover:bg-tile" : ""}`}
        {...(canOpen ? { "aria-label": t(m.abrirFicha, { v: r.descricao ?? t(m.pokemon) }), ...sheetTrigger((el) => openSheet({ kind: "pokemon", pokemon: { ...f, dono: r.vendedor ?? undefined } }, el)) } : {})}
      >
      <span className="grid size-10 shrink-0 place-items-center">
        {r.tipo === "pokemon" ? <PokemonSprite looktype={lookOf(f as never)} size={40} /> : r.itemIcon ? <ItemSprite icon={r.itemIcon} size={36} alt="" /> : <span className="text-2xl" aria-hidden>📦</span>}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 font-semibold">
          <span className="truncate">{L(r.descricao) || "—"}</span>
          {f?.shiny && <ShinyMark />}
        </p>
        {r.tipo === "pokemon" && f && <PokemonSelos pk={f as never} compact className="my-1" />}
        <p className="truncate text-xs text-mute">
          {when} · {who}
        </p>
      </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-0.5">
        <Money v={r.bruto} moeda={(r.moeda ?? "gold") as Moeda} className="font-semibold" />
        <Variation row={r} />
      </div>
    </li>
  );
}

/** Vendas: o que está sendo vendido no servidor (referência de preço) e o extrato da conta, agrupado por dia. */
export function HistoryTab() {
  const tt = useT();
  const [mode, setMode] = usePref<Mode>("mercado.vendas.modo", ["global", "vendas", "compras"], "global");
  const [account, setAccount] = useState<number | undefined>(undefined);
  const [tipo, setTipo] = useState("");
  const [moeda, setMoeda] = useState("");
  const [busca, setBusca] = useState("");
  const [applied, setApplied] = useState("");
  const [item, setItem] = useState<{ id: number; name: string } | null>(null); // item escolhido na busca
  const [showList, setShowList] = useState(false);
  const [page, setPage] = useState(0);
  const L = useItemLabel();
  const canSearch = tipo === "" || tipo === "item" || tipo === "pokemon";
  const ov = useAsync(() => marketApi.overview(), [], { every: 300000, skip: !(tipo === "" || tipo === "item") });
  const names = useAsync(() => marketApi.pokemonNames(), [], { skip: !(tipo === "" || tipo === "pokemon") });
  type Hit = { kind: "item"; id: number; name: string; icon: string | null } | { kind: "pokemon"; name: string; id: number };
  const hits = useMemo<Hit[]>(() => {
    const q = busca.trim().toLowerCase();
    if (!q || item || applied) return [];
    const out: Hit[] = [];
    if (tipo !== "pokemon") for (const i of ov.data?.items ?? []) if (i.name.toLowerCase().includes(q) || L(i.name, i.id).toLowerCase().includes(q)) out.push({ kind: "item", id: i.id, name: i.name, icon: i.icon });
    if (tipo !== "item") for (const n of names.data?.names ?? []) if (n.name.toLowerCase().includes(q)) out.push({ kind: "pokemon", name: n.name, id: n.id });
    // quem começa com o texto vem primeiro
    return out.sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q))).slice(0, 8);
  }, [ov.data, names.data, busca, item, applied, tipo, L]);
  const pick = (h: Hit) => {
    setShowList(false);
    setPage(0);
    if (h.kind === "item") {
      setTipo("item");
      setItem({ id: h.id, name: h.name });
      setApplied("");
      setBusca(L(h.name, h.id));
    } else {
      setTipo("pokemon");
      setItem(null);
      setApplied(h.name);
      setBusca(h.name);
    }
  };
  const clearSearch = () => {
    setItem(null);
    setApplied("");
    setBusca("");
    setPage(0);
  };
  const personal = mode !== "global";
  const gemsOnly = tipo === "deposito" || tipo === "saque";

  const res = useAsync(
    async () => {
      const r = await marketApi.tape({ mode, page, tipo, moeda: gemsOnly ? "" : moeda, itemId: tipo === "item" ? item?.id : undefined, busca: applied, elemento: "", soShiny: false, soP5: false, account: personal ? account : undefined });
      if (!r || !Array.isArray(r.rows)) throw new Error(tr(m.falhaHistorico));
      return r;
    },
    [mode, page, tipo, moeda, applied, item, account, personal],
    { every: 30000, skip: personal && account === undefined },
  );
  const go = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(0);
  };
  const rows = res.data?.rows ?? [];

  const groups = useMemo(() => {
    const out: { day: string; rows: TapeRow[] }[] = [];
    for (const r of rows) {
      const day = r.em ? dayHeading(r.em) : "—";
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(r);
      else out.push({ day, rows: [r] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, tt]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          label={tt(m.qualHistorico)}
          value={mode}
          onChange={go(setMode)}
          options={[
            { id: "global", label: tt(m.servidor) },
            { id: "vendas", label: tt(m.minhasVendas) },
            { id: "compras", label: tt(m.minhasCompras) },
          ]}
        />
        {personal && <AccountPicker value={account} onChange={setAccount} label="" />}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select className="field" value={tipo} onChange={(e) => {
            setItem(null);
            setBusca("");
            setApplied("");
            go(setTipo)(e.target.value);
          }} aria-label={tt(m.tipo)}>
          {TIPOS.filter((t) => mode === "global" || (t.id !== "deposito" && t.id !== "saque")).map((t) => (
            <option key={t.id} value={t.id}>
              {tt(t.label)}
            </option>
          ))}
        </select>
        {!gemsOnly && (
          <select className="field" value={moeda} onChange={(e) => go(setMoeda)(e.target.value)} aria-label={tt(m.moeda)}>
            <option value="">{tt(m.goldEGemas)}</option>
            <option value="gold">{tt(m.soGold)}</option>
            <option value="orb">{tt(m.soGemas)}</option>
          </select>
        )}
        {canSearch && (
          <form
            className="relative flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (hits[0]) pick(hits[0]);
              else if (tipo === "pokemon" && busca.trim()) {
                setApplied(busca.trim());
                setPage(0);
                setShowList(false);
              }
            }}
          >
            <div className="relative">
              <input
                className="field w-52 pr-8"
                type="search"
                placeholder={tipo === "item" ? tt(m.nomeItem) : tipo === "pokemon" ? tt(m.nomePokemon) : tt(m.nomeAmbos)}
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value);
                  setItem(null);
                  setApplied("");
                  setShowList(true);
                  setPage(0);
                }}
                onFocus={() => setShowList(true)}
                onBlur={() => window.setTimeout(() => setShowList(false), 120)}
                maxLength={40}
                aria-label={tt(m.buscarNome)}
                aria-autocomplete="list"
              />
              {(item || applied) && (
                <button type="button" onClick={clearSearch} aria-label={tt(m.limparBusca)} className="absolute right-1.5 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-mute hover:text-fg">
                  <X className="size-4" aria-hidden />
                </button>
              )}
              {showList && hits.length > 0 && (
                <ul role="listbox" className="dialog absolute left-0 top-full z-30 mt-1 max-h-72 w-72 max-w-[calc(100vw-2rem)] overflow-auto !rounded-well p-1">
                  {hits.map((h) => (
                    <li key={`${h.kind}${h.id}`} role="option" aria-selected="false">
                      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(h)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium hover:bg-raised">
                        {h.kind === "item" ? <ItemSprite icon={h.icon} size={26} alt="" /> : <PokemonSprite species={h.id} size={30} />}
                        <span className="min-w-0 flex-1 truncate">{h.kind === "item" ? L(h.name, h.id) : h.name}</span>
                        {tipo === "" && <span className="shrink-0 text-[11px] font-medium text-mute">{h.kind === "item" ? tt(m.item) : tt(m.pokemon)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button className="btn" type="submit">
              <Search className="size-4" aria-hidden /> {tt(m.buscar)}
            </button>
          </form>
        )}
      </div>

      <p className="text-xs text-mute">
        {mode === "global"
          ? canSearch && !item && !applied
            ? tt(m.hintGlobalBusca)
            : tt(m.hintGlobal)
          : mode === "vendas"
            ? tt(m.hintVendas)
            : tt(m.hintCompras)}
      </p>

      {res.loading && !res.data ? (
        <Loading />
      ) : res.error && !res.data ? (
        <ErrorBox error={res.error} onRetry={res.reload} />
      ) : rows.length === 0 ? (
        <p className="card p-8 text-center text-sm text-mute">{tt(m.nenhuma)}</p>
      ) : (
        <>
          <div className="space-y-4">
            {groups.map((g) => (
              <section key={g.day}>
                <h3 className="mb-2 px-1 text-sm font-semibold text-mute">{g.day}</h3>
                <ul className="card divide-y divide-line">
                  {g.rows.map((r, i) => (
                    <Row key={`${r.em}-${i}`} r={r} mode={mode} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <Pager page={page} onPage={setPage} hasMore={res.data?.total != null ? (page + 1) * rows.length < res.data.total : rows.length >= 20} />
        </>
      )}
    </div>
  );
}
