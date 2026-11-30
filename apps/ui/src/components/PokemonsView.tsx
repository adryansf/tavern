import { AnimatePresence, motion } from "framer-motion";
import { ArchiveRestore, BookLock, FileText, LayoutGrid, List, Search, Store, Swords, Trash2, UserPlus, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { TypeChip } from "@/components/HuntRow";
import { OverflowMenu, type MenuItem } from "@/components/OverflowMenu";
import { PokemonSelos, SelosLegendButton } from "@/components/PokemonSelos";
import { SellDialog, sellBlocker, type SellTarget } from "@/components/SellDialog";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { teamSlots } from "@/components/TeamManager";
import { Coin, ConfirmDialog } from "@/components/ui";
import { actions } from "@/lib/actions";
import { sellDepot, usePokemons } from "@/lib/api";
import { msgs, useT, type StrMsg } from "@/lib/i18n";
import { usePref, usePrefBool } from "@/lib/prefs";
import { accountNumber, sheetTrigger, useSheet } from "@/lib/sheet";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { TYPE_NAME } from "@/lib/typeChart";
import type { PokemonRow, SellDepotResult } from "@/lib/types";
import { fmtInt, fmtShort } from "@/lib/utils";
import type { Valuation } from "@/lib/valuation";

const m = msgs({
  gemTitle: {
    pt: "Valor estimado em Gemas (mediana das vendas recentes da espécie)",
    en: "Estimated value in Gems (median of the species' recent sales)",
    es: "Valor estimado en Gemas (mediana de las ventas recientes de la especie)",
  },
  ativo: { pt: "Ativo", en: "Active", es: "Activo" },
  falhaDepot: { pt: "Falha ao vender o Depot.", en: "Failed to sell the Depot.", es: "Error al vender el Depot." },
  falhaEnviar: { pt: "Falha ao enviar.", en: "Failed to send.", es: "Error al enviar." },
  verFicha: { pt: "Ver ficha", en: "View details", es: "Ver ficha" },
  colocarEquipe: { pt: "Colocar na equipe", en: "Add to team", es: "Poner en el equipo" },
  colocarCheia: { pt: "Colocar na equipe (cheia)", en: "Add to team (full)", es: "Poner en el equipo (lleno)" },
  useGerenciar: {
    pt: "Use Gerenciar equipe na conta para trocar",
    en: "Use Manage team on the account to swap",
    es: "Usa Gestionar equipo en la cuenta para cambiar",
  },
  contaOffline: { pt: "Conta offline — conecte para agir", en: "Account offline — connect to act", es: "Cuenta offline — conéctala para actuar" },
  acaoEmAndamento: { pt: "Aguarde a ação atual terminar", en: "Wait for the current action to finish", es: "Espera a que termine la acción actual" },
  entrouEquipe: { pt: "{nome} entrou na equipe.", en: "{nome} joined the team.", es: "{nome} entró al equipo." },
  moverColecao: { pt: "Mover para a Coleção", en: "Move to Collection", es: "Mover a la Colección" },
  foiColecao: { pt: "{nome} foi para a Coleção.", en: "{nome} moved to the Collection.", es: "{nome} pasó a la Colección." },
  moverDepot: { pt: "Mover para o Depot", en: "Move to Depot", es: "Mover al Depot" },
  foiDepot: { pt: "{nome} foi para o Depot.", en: "{nome} moved to the Depot.", es: "{nome} pasó al Depot." },
  anunciar: { pt: "Anunciar no mercado", en: "List on the market", es: "Anunciar en el mercado" },
  venderNpc: { pt: "Vender ao NPC", en: "Sell to NPC", es: "Vender al NPC" },
  ondeEsta: { pt: "Onde está", en: "Location", es: "Dónde está" },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  nomeOuTipo: { pt: "Nome ou tipo", en: "Name or type", es: "Nombre o tipo" },
  buscarPokemon: { pt: "Buscar Pokémon por nome ou tipo", en: "Search Pokémon by name or type", es: "Buscar Pokémon por nombre o tipo" },
  ordenar: { pt: "Ordenar", en: "Sort", es: "Ordenar" },
  grade: { pt: "Grade", en: "Grid", es: "Cuadrícula" },
  lista: { pt: "Lista", en: "List", es: "Lista" },
  venderDepot: { pt: "Vender Depot", en: "Sell Depot", es: "Vender Depot" },
  venderNDepot: { pt: "Vender {n} do Depot", en: "Sell {n} from Depot", es: "Vender {n} del Depot" },
  contaOfflineMotivo: { pt: "{nick} está offline", en: "{nick} is offline", es: "{nick} está offline" },
  nenhumaOnlineMotivo: { pt: "Nenhuma conta online", en: "No accounts online", es: "Ninguna cuenta online" },
  nenhumVendavelCurto: { pt: "Nenhum Pokémon vendável no Depot", en: "No sellable Pokémon in Depot", es: "Ningún Pokémon vendible en el Depot" },
  soOnlineAviso: {
    pt: "Só contas online ({on}/{tot}) · ignorando offline: {off}",
    en: "Online accounts only ({on}/{tot}) · skipping offline: {off}",
    es: "Solo cuentas online ({on}/{tot}) · omitiendo offline: {off}",
  },
  nenhumVendavel: {
    pt: "Nenhum Pokémon vendável no Depot dessa seleção.",
    en: "No sellable Pokémon in the Depot for this selection.",
    es: "Ningún Pokémon vendible en el Depot de esta selección.",
  },
  depotVendido: {
    pt: (v: { n: string; g: string }) => <>Depot vendido: {v.n} Pokémon por{" "}<span className="tnum text-coin">{v.g}</span> Gold.</>,
    en: (v: { n: string; g: string }) => <>Depot sold: {v.n} Pokémon for{" "}<span className="tnum text-coin">{v.g}</span> Gold.</>,
    es: (v: { n: string; g: string }) => <>Depot vendido: {v.n} Pokémon por{" "}<span className="tnum text-coin">{v.g}</span> Oro.</>,
  },
  vendidos: { pt: "{n} vendidos · {g} Gold", en: "{n} sold · {g} Gold", es: "{n} vendidos · {g} Oro" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
  naoCarregou: {
    pt: "Não foi possível carregar os Pokémon ({e}).",
    en: "Couldn't load the Pokémon ({e}).",
    es: "No se pudieron cargar los Pokémon ({e}).",
  },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  deTotal: { pt: "{a} de {b} Pokémon", en: "{a} of {b} Pokémon", es: "{a} de {b} Pokémon" },
  nenhumFiltro: { pt: "Nenhum Pokémon com esses filtros.", en: "No Pokémon match these filters.", es: "Ningún Pokémon con esos filtros." },
  abrirFicha: { pt: "Abrir a ficha de {nome}", en: "Open {nome}'s details", es: "Abrir la ficha de {nome}" },
  nv: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  poderValor: { pt: "Poder: {n}", en: "Power: {n}", es: "Poder: {n}" },
  acoesDe: { pt: "Ações de {nome}", en: "Actions for {nome}", es: "Acciones de {nome}" },
  thConta: { pt: "Conta", en: "Account", es: "Cuenta" },
  thOnde: { pt: "Onde", en: "Where", es: "Dónde" },
  thNv: { pt: "Nv.", en: "Lv.", es: "Nv." },
  thPoder: { pt: "Poder", en: "Power", es: "Poder" },
  thAtributos: { pt: "Atributos", en: "Attributes", es: "Atributos" },
  thTipos: { pt: "Tipos", en: "Types", es: "Tipos" },
  anterior: { pt: "← Anterior", en: "← Previous", es: "← Anterior" },
  pagina: { pt: "Página {a} de {b}", en: "Page {a} of {b}", es: "Página {a} de {b}" },
  proxima: { pt: "Próxima →", en: "Next →", es: "Siguiente →" },
  venderTodoQ: { pt: "Vender {n} do Depot?", en: "Sell {n} from Depot?", es: "¿Vender {n} del Depot?" },
  confirmResumo: {
    pt: (v: { n: string; contas: string }) => (
      <>
        Isso vai vender <b className="text-fg">{v.n} Pokémon não trancados</b> do Depot de <b className="text-fg">{v.contas}</b>. Os
        protegidos na Coleção, equipe, iniciais e com Exp. Share ficam preservados.
      </>
    ),
    en: (v: { n: string; contas: string }) => (
      <>
        This will sell <b className="text-fg">{v.n} unlocked Pokémon</b> from the Depot of <b className="text-fg">{v.contas}</b>.
        Protected ones in Collection, team, starters, and holding Exp. Share are kept.
      </>
    ),
    es: (v: { n: string; contas: string }) => (
      <>
        Esto venderá <b className="text-fg">{v.n} Pokémon no bloqueados</b> del Depot de <b className="text-fg">{v.contas}</b>. Los
        protegidos en Colección, equipo, iniciales y con Exp. Share se conservan.
      </>
    ),
  },
  confirmOfflineIgnoradas: {
    pt: (v: { off: string }) => (
      <>
        Contas offline serão ignoradas: <b className="text-fg">{v.off}</b>.
      </>
    ),
    en: (v: { off: string }) => (
      <>
        Offline accounts will be skipped: <b className="text-fg">{v.off}</b>.
      </>
    ),
    es: (v: { off: string }) => (
      <>
        Las cuentas offline se omitirán: <b className="text-fg">{v.off}</b>.
      </>
    ),
  },
  confirmDicaUnico: {
    pt: () => (
      <>
        Para vender só um, use o menu <b className="text-fg">⋯</b> do Pokémon → <b className="text-fg">Vender ao NPC</b>.
      </>
    ),
    en: () => (
      <>
        To sell just one, use the Pokémon's <b className="text-fg">⋯</b> menu → <b className="text-fg">Sell to NPC</b>.
      </>
    ),
    es: () => (
      <>
        Para vender solo uno, usa el menú <b className="text-fg">⋯</b> del Pokémon → <b className="text-fg">Vender al NPC</b>.
      </>
    ),
  },
  irreversivel: {
    pt: "Esta ação não pode ser desfeita.",
    en: "This can't be undone.",
    es: "Esta acción no se puede deshacer.",
  },
});

const EASE = [0.22, 1, 0.36, 1] as const;

const PAGE = 48;
type SortKey = "power" | "level" | "grade" | "quality" | "potency" | "iv" | "recent" | "name";
type Where = "all" | "team" | "depot" | "colecao";

const SORTS: Record<SortKey, { label: StrMsg; fn: (a: PokemonRow, b: PokemonRow) => number }> = {
  power: { label: { pt: "Poder", en: "Power", es: "Poder" }, fn: (a, b) => (b.power ?? 0) - (a.power ?? 0) },
  level: { label: { pt: "Nível", en: "Level", es: "Nivel" }, fn: (a, b) => b.level - a.level },
  grade: { label: { pt: "Nota", en: "Score", es: "Nota" }, fn: (a, b) => (b.grade ?? 0) - (a.grade ?? 0) },
  quality: { label: { pt: "Qualidade", en: "Quality", es: "Calidad" }, fn: (a, b) => (b.quality ?? 0) - (a.quality ?? 0) },
  potency: { label: { pt: "Potência", en: "Potency", es: "Potencia" }, fn: (a, b) => (b.potency ?? 0) - (a.potency ?? 0) },
  iv: { label: { pt: "IV total", en: "IV total", es: "IV total" }, fn: (a, b) => b.ivTotal - a.ivTotal },
  recent: { label: { pt: "Mais recentes", en: "Most recent", es: "Más recientes" }, fn: (a, b) => (b.caughtAt ?? 0) - (a.caughtAt ?? 0) },
  name: { label: { pt: "Nome (A–Z)", en: "Name (A–Z)", es: "Nombre (A–Z)" }, fn: (a, b) => a.name.localeCompare(b.name) },
};

const whereOf = (p: PokemonRow): Exclude<Where, "all"> => (p.slot !== null || p.active ? "team" : p.inCollection ? "colecao" : "depot");
const WHERE_LABEL: Record<Exclude<Where, "all">, StrMsg> = {
  team: { pt: "Equipe", en: "Team", es: "Equipo" },
  depot: { pt: "Depot", en: "Depot", es: "Depot" },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
};
const WHERE_TONE: Record<Exclude<Where, "all">, string> = {
  team: "bg-brand/15 text-brand",
  depot: "bg-surface text-mute",
  colecao: "bg-info/10 text-info",
};

function useMinWidth(px: number) {
  const q = `(min-width: ${px}px)`;
  const [ok, setOk] = useState(() => (typeof matchMedia === "function" ? matchMedia(q).matches : true));
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(q);
    const on = () => setOk(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return ok;
}

/** Item desabilitado com motivo visível em uma segunda linha (para usuários de toque e desktop). */
function disabledItem(key: string, Icon: LucideIcon, label: string, reason: string): MenuItem {
  return {
    kind: "custom",
    key,
    render: () => (
      <div
        role="menuitem"
        aria-disabled="true"
        className="flex w-full cursor-not-allowed items-start gap-2.5 rounded-md px-2.5 py-2 text-left text-sm text-fg opacity-50"
      >
        <Icon className="mt-0.5 size-4 shrink-0 text-mute" aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="truncate leading-tight">{label}</div>
          <div className="mt-0.5 text-[11px] leading-snug text-mute">{reason}</div>
        </div>
      </div>
    ),
    native: [{ icon: Icon, label: `${label} (${reason})`, disabled: true, onSelect: () => {} }],
  };
}

/** Valor estimado de um shiny, em linha própria. */
function GemTag({ v }: { v: number }) {
  const t = useT();
  return (
    <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-xs font-semibold text-mute tnum" title={t(m.gemTitle)}>
      <Coin kind="gem" size={12} />
      {fmtShort(Math.round(v))}
    </span>
  );
}

function WhereBadge({ p }: { p: PokemonRow }) {
  const w = whereOf(p);
  const t = useT();
  return (
    <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${WHERE_TONE[w]}`}>
      {p.active ? t(m.ativo) : t(WHERE_LABEL[w])}
    </span>
  );
}

/** Pokémon de uma conta ou de todas: filtros, ficha e ações por Pokémon (equipe, Coleção/Depot, anunciar, vender ao NPC). */
export function PokemonsView({ account, valuation }: { account: string; valuation?: Valuation | null }) {
  const tl = useT();
  const [refreshNonce, setRefreshNonce] = useState(0);
  const { rows, error } = usePokemons(account, refreshNonce);
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const openSheet = useSheet();
  const isSm = useMinWidth(640);
  const shinyGems = useMemo(() => new Map((valuation?.shinies ?? []).map((v) => [`${v.account}-${v.id}`, v.gems])), [valuation]);
  const gemsOf = (p: PokemonRow) => (p.shiny ? shinyGems.get(`${accountNumber(p.account)}-${p.id}`) : null);
  const [query, setQuery] = useState("");
  const [shiny, setShiny] = usePrefBool("pokemons.shiny", false);
  const [where, setWhere] = usePref<Where>("pokemons.onde", ["all", "team", "depot", "colecao"], "all");
  const [sort, setSort] = usePref<SortKey>(
    "pokemons.ordem",
    ["power", "level", "grade", "quality", "potency", "iv", "recent", "name"],
    "power",
  );
  const [layout, setLayout] = usePref<"grid" | "list">("pokemons.layout", ["grid", "list"], "grid");
  const [page, setPage] = useState(0);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selling, setSelling] = useState(false);
  const [sellResult, setSellResult] = useState<SellDepotResult[] | null>(null);
  const [sellFailed, setSellFailed] = useState<string | null>(null);
  const [sellTarget, setSellTarget] = useState<{ target: SellTarget; account: string; mode: "market" | "npc" } | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => setPage(0), [query, shiny, where, sort, account]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const nick = (id: string) => accounts[id]?.nick ?? id;
  const targetIds = useMemo(() => (account === "all" ? ids : [account]), [account, ids]);
  const onlineTargets = useMemo(() => targetIds.filter((id) => accounts[id]?.status === "online"), [targetIds, accounts]);
  const offlineTargets = useMemo(() => targetIds.filter((id) => accounts[id]?.status !== "online"), [targetIds, accounts]);

  const sellableOnline = useMemo(
    () => (rows ?? []).filter((p) => whereOf(p) === "depot" && !sellBlocker(p) && accounts[p.account]?.status === "online"),
    [rows, accounts],
  );
  const perOnlineAcc = useMemo(
    () =>
      onlineTargets
        .map((id) => ({ id, nick: nick(id), count: sellableOnline.filter((p) => p.account === id).length }))
        .filter((x) => x.count > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [onlineTargets, sellableOnline, accounts],
  );

  const sellTargetSummary =
    account === "all"
      ? perOnlineAcc.map((x) => `${x.nick} (${fmtInt(x.count)})`).join(", ") || onlineTargets.map(nick).join(", ")
      : nick(account);

  const depotDisabledReason = useMemo(() => {
    if (onlineTargets.length === 0) {
      return account !== "all" ? tl(m.contaOfflineMotivo, { nick: nick(account) }) : tl(m.nenhumaOnlineMotivo);
    }
    if (rows && sellableOnline.length === 0) return tl(m.nenhumVendavelCurto);
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onlineTargets.length, account, accounts, rows, sellableOnline.length, tl]);

  const canSellDepot = Boolean(rows && onlineTargets.length > 0 && sellableOnline.length > 0);
  const refresh = (delay = 1200) => setTimeout(() => setRefreshNonce((n) => n + 1), delay);

  async function handleConfirmSell() {
    setSelling(true);
    setSellFailed(null);
    try {
      const results =
        account === "all"
          ? (await Promise.all(onlineTargets.map((id) => sellDepot(id)))).flat()
          : await sellDepot(account);
      setSellResult(results);
      setConfirmOpen(false);
      refresh();
    } catch (e) {
      setSellFailed(e instanceof Error ? e.message : tl(m.falhaDepot));
    } finally {
      setSelling(false);
    }
  }

  const act = async (p: PokemonRow, fn: () => Promise<unknown>, done: string) => {
    const key = `${p.account}-${p.id}`;
    setBusyId(key);
    try {
      await fn();
      setNotice({ ok: true, text: done });
      refresh(800);
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : tl(m.falhaEnviar) });
    } finally {
      setBusyId(null);
    }
  };

  const menuFor = (p: PokemonRow): MenuItem[] => {
    const online = accounts[p.account]?.status === "online";
    const w = whereOf(p);
    const freeSlot = teamSlots(accounts[p.account]?.team).indexOf(null);
    const blocked = sellBlocker(p);
    const busy = busyId !== null;
    const statusReason = !online ? tl(m.contaOffline) : busy ? tl(m.acaoEmAndamento) : null;

    const teamItem: MenuItem | false =
      w !== "team" &&
      (statusReason || freeSlot < 0
        ? disabledItem(
            "team",
            UserPlus,
            freeSlot >= 0 ? tl(m.colocarEquipe) : tl(m.colocarCheia),
            statusReason ?? tl(m.useGerenciar),
          )
        : {
            icon: UserPlus,
            label: tl(m.colocarEquipe),
            onSelect: () => void act(p, () => actions.moveTeam(p.account, p.id, freeSlot), tl(m.entrouEquipe, { nome: p.name })),
          });

    const toColItem: MenuItem | false =
      w === "depot" &&
      (statusReason
        ? disabledItem("to-col", BookLock, tl(m.moverColecao), statusReason)
        : {
            icon: BookLock,
            label: tl(m.moverColecao),
            onSelect: () => void act(p, () => actions.moveCollection(p.account, p.id, "colecao"), tl(m.foiColecao, { nome: p.name })),
          });

    const toDepotItem: MenuItem | false =
      w === "colecao" &&
      (statusReason
        ? disabledItem("to-depot", ArchiveRestore, tl(m.moverDepot), statusReason)
        : {
            icon: ArchiveRestore,
            label: tl(m.moverDepot),
            onSelect: () => void act(p, () => actions.moveCollection(p.account, p.id, "depot"), tl(m.foiDepot, { nome: p.name })),
          });

    const sellReason = statusReason ?? blocked;
    const marketItem: MenuItem = sellReason
      ? disabledItem("market", Store, tl(m.anunciar), sellReason)
      : {
          icon: Store,
          label: tl(m.anunciar),
          onSelect: () => setSellTarget({ target: { kind: "pokemon", pk: p }, account: p.account, mode: "market" }),
        };

    const npcItem: MenuItem = sellReason
      ? disabledItem("npc", Trash2, tl(m.venderNpc), sellReason)
      : {
          icon: Trash2,
          label: tl(m.venderNpc),
          iconClass: "text-danger",
          onSelect: () => setSellTarget({ target: { kind: "pokemon", pk: p }, account: p.account, mode: "npc" }),
        };

    return [
      { icon: FileText, label: tl(m.verFicha), onSelect: () => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }) },
      teamItem,
      toColItem,
      toDepotItem,
      { kind: "separator", key: "sep" },
      marketItem,
      npcItem,
    ].filter(Boolean) as MenuItem[];
  };

  const counts = useMemo(() => {
    const c = { all: 0, team: 0, depot: 0, colecao: 0 };
    for (const p of rows ?? []) {
      c.all++;
      c[whereOf(p)]++;
    }
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    if (!rows) return [];
    const q = query.trim().toLowerCase();
    return rows
      .filter(
        (p) =>
          (!shiny || p.shiny) &&
          (where === "all" || whereOf(p) === where) &&
          (!q ||
            p.name.toLowerCase().includes(q) ||
            p.types.some((tp) => tp.toLowerCase().includes(q) || (TYPE_NAME[tp] && tl(TYPE_NAME[tp]).toLowerCase().includes(q)))),
      )
      .sort(SORTS[sort].fn);
  }, [rows, query, shiny, where, sort, tl]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE));
  const slice = shown.slice(page * PAGE, (page + 1) * PAGE);
  const effectiveLayout = isSm ? layout : "grid";

  return (
    <div className="card p-3 sm:p-4">
      {/* Barra de filtros: onde está, busca, shiny, ordem, visualização e a venda em massa (só na aba Depot). */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full rounded-well bg-tile p-0.5 text-sm sm:w-auto" role="tablist" aria-label={tl(m.ondeEsta)}>
          {(["all", "team", "depot", "colecao"] as const).map((w) => (
            <button
              key={w}
              role="tab"
              aria-selected={where === w}
              onClick={() => setWhere(w)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 font-semibold transition-colors ${
                where === w ? "bg-raised text-fg" : "text-mute hover:text-fg"
              }`}
            >
              {w === "all" ? tl(m.todos) : tl(WHERE_LABEL[w])}
              {rows && <span className="tnum text-xs font-normal text-mute">{fmtInt(counts[w])}</span>}
            </button>
          ))}
        </div>
        <label className="relative min-w-[12rem] flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute" aria-hidden />
          <input
            type="search"
            aria-label={tl(m.buscarPokemon)}
            className="field w-full pl-8"
            placeholder={tl(m.nomeOuTipo)}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="flex w-full flex-wrap items-center gap-1.5">
          <button className="btn shrink-0" data-active={shiny} aria-pressed={shiny} onClick={() => setShiny((v) => !v)}>
            ✨ Shiny
          </button>
          <select className="field w-auto shrink-0" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label={tl(m.ordenar)}>
            {Object.entries(SORTS).map(([k, v]) => (
              <option key={k} value={k}>
                {tl(v.label)}
              </option>
            ))}
          </select>
          <div className="hidden shrink-0 rounded-well bg-tile p-0.5 sm:flex">
            {(
              [
                ["grid", LayoutGrid, tl(m.grade)],
                ["list", List, tl(m.lista)],
              ] as const
            ).map(([id, Icon, label]) => (
              <button
                key={id}
                aria-label={label}
                title={label}
                aria-pressed={layout === id}
                onClick={() => setLayout(id)}
                className={`grid size-8 place-items-center rounded-lg ${layout === id ? "bg-raised text-fg" : "text-mute"}`}
              >
                <Icon size={15} />
              </button>
            ))}
          </div>

          {where === "depot" && (
            <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
              {depotDisabledReason ? (
                <span className="text-xs font-medium text-mute">{depotDisabledReason}</span>
              ) : account === "all" && offlineTargets.length > 0 ? (
                <span className="text-xs text-mute">
                  {tl(m.soOnlineAviso, {
                    on: onlineTargets.length,
                    tot: targetIds.length,
                    off: offlineTargets.map(nick).join(", "),
                  })}
                </span>
              ) : null}
              <button
                type="button"
                disabled={!canSellDepot}
                className="btn shrink-0 border-danger/40 text-danger hover:border-danger hover:bg-danger/10"
                onClick={() => {
                  setSellFailed(null);
                  setConfirmOpen(true);
                }}
              >
                {rows && onlineTargets.length > 0 ? tl(m.venderNDepot, { n: fmtInt(sellableOnline.length) }) : tl(m.venderDepot)}
              </button>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {notice && (
          <motion.p
            key="notice"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role={notice.ok ? "status" : "alert"}
            className={`mt-2 text-sm ${notice.ok ? "text-success" : "text-danger"}`}
          >
            {notice.text}
          </motion.p>
        )}
        {sellResult && (
          <motion.div
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: "auto", marginTop: 10 }}
            exit={{ opacity: 0, height: 0, marginTop: 0, transition: { duration: 0.2 } }}
            transition={{ duration: 0.3, ease: EASE }}
            className="overflow-hidden"
          >
            <div className="tile space-y-1 bg-success/10 px-3 py-2.5 text-sm">
              {sellResult.every((r) => r.ok && !r.qty) ? (
                <div className="font-semibold text-fg">{tl(m.nenhumVendavel)}</div>
              ) : (
                <>
                  <div className="font-semibold text-fg">
                    {tl(m.depotVendido, {
                      n: fmtInt(sellResult.reduce((s, r) => s + (r.qty ?? 0), 0)),
                      g: fmtShort(sellResult.reduce((s, r) => s + (r.gained ?? 0), 0)),
                    })}
                  </div>
                  {sellResult.length > 1 && (
                    <ul className="space-y-0.5 text-mute">
                      {sellResult.map((r) => (
                        <li key={r.account}>
                          {r.nick}: {r.ok ? tl(m.vendidos, { n: fmtInt(r.qty ?? 0), g: fmtShort(r.gained ?? 0) }) : <span className="text-danger">{r.error}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {sellResult.some((r) => !r.ok) && sellResult.length === 1 && <div className="text-danger">{sellResult[0].error}</div>}
                </>
              )}
              <button className="text-xs font-semibold text-mute underline underline-offset-2 hover:text-fg" onClick={() => setSellResult(null)}>
                {tl(m.fechar)}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-3 border-t border-line pt-3">
        {error && !rows && <p className="py-10 text-center text-danger">{tl(m.naoCarregou, { e: error })}</p>}
        {!rows && !error && <p className="py-10 text-center text-mute">{tl(m.carregando)}</p>}

        {rows && (
          <>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="tnum text-sm text-mute">
                {tl(m.deTotal, { a: fmtInt(shown.length), b: fmtInt(rows.length) })}
              </span>
              <SelosLegendButton />
            </div>
            {shown.length === 0 ? (
              <p className="py-10 text-center text-mute">{tl(m.nenhumFiltro)}</p>
            ) : effectiveLayout === "grid" ? (
              <ul key={`g${page}`} className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {slice.map((p, i) => (
                  <motion.li
                    key={`${p.account}-${p.id}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: EASE, delay: Math.min(i, 16) * 0.012 }}
                    className={`tile flex items-center gap-2.5 p-2 transition-colors hover:bg-raised ${busyId === `${p.account}-${p.id}` ? "opacity-60" : ""}`}
                  >
                    <button
                      type="button"
                      className="grid size-14 shrink-0 place-items-center rounded-well bg-void/50"
                      aria-label={tl(m.abrirFicha, { nome: p.name })}
                      {...sheetTrigger((el) => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }, el))}
                    >
                      <PokemonSprite looktype={p.looktype} size={52} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-semibold">
                        <span className="max-w-full truncate">{p.name}</span>
                        {p.shiny && <ShinyMark />}
                        <WhereBadge p={p} />
                      </div>
                      <div className="tnum mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
                        <span className="whitespace-nowrap">{tl(m.nv, { n: fmtInt(p.level) })}</span>
                        <span className="inline-flex items-center gap-1 whitespace-nowrap" title={tl(m.poderValor, { n: fmtInt(p.power ?? 0) })}>
                          <Swords className="size-3 shrink-0" aria-hidden />
                          {fmtShort(p.power ?? 0)}
                        </span>
                      </div>
                      {gemsOf(p) ? (
                        <div className="mt-0.5">
                          <GemTag v={gemsOf(p) as number} />
                        </div>
                      ) : null}
                      <PokemonSelos pk={p} compact interactive className="mt-1" />
                      {account === "all" && <div className="mt-0.5 truncate text-[11px] text-mute">{nick(p.account)}</div>}
                    </div>
                    <OverflowMenu items={menuFor(p)} label={tl(m.acoesDe, { nome: p.name })} className="self-start px-2 py-1" />
                  </motion.li>
                ))}
              </ul>
            ) : (
              <div key={`l${page}`} className="-mx-3 overflow-x-auto sm:mx-0">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-line text-sm text-mute">
                      <th className="py-2 pl-3 pr-2 font-normal sm:pl-0">Pokémon</th>
                      {account === "all" && <th className="px-2 py-2 font-normal">{tl(m.thConta)}</th>}
                      <th className="px-2 py-2 font-normal">{tl(m.thOnde)}</th>
                      <th className="px-2 py-2 text-right font-normal">{tl(m.thNv)}</th>
                      <th className="px-2 py-2 text-right font-normal">{tl(m.thPoder)}</th>
                      <th className="px-3 py-2 font-normal">{tl(m.thAtributos)}</th>
                      <th className="px-2 py-2 font-normal">{tl(m.thTipos)}</th>
                      <th className="w-10 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((p) => (
                      <tr key={`${p.account}-${p.id}`} className="border-b border-line transition-colors hover:bg-tile">
                        <td className="py-1 pl-3 pr-2 sm:pl-0">
                          <button
                            type="button"
                            className="flex items-center gap-2 text-left font-medium"
                            onClick={(e) => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }, e.currentTarget)}
                          >
                            <PokemonSprite looktype={p.looktype} size={40} />
                            {p.name}
                            {p.shiny && <ShinyMark />}
                            {gemsOf(p) ? <GemTag v={gemsOf(p) as number} /> : null}
                          </button>
                        </td>
                        {account === "all" && <td className="px-2 py-1 text-sm text-mute">{nick(p.account)}</td>}
                        <td className="px-2 py-1">
                          <WhereBadge p={p} />
                        </td>
                        <td className="tnum px-2 py-1 text-right">{fmtInt(p.level)}</td>
                        <td className="tnum px-2 py-1 text-right">{fmtInt(p.power ?? 0)}</td>
                        <td className="px-3 py-1">
                          <PokemonSelos pk={p} interactive />
                        </td>
                        <td className="px-2 py-1">
                          <span className="flex flex-wrap gap-1">
                            {p.types.map((t) => (
                              <TypeChip key={t} type={t} />
                            ))}
                          </span>
                        </td>
                        <td className="py-1 pr-3 text-right sm:pr-0">
                          <OverflowMenu items={menuFor(p)} label={tl(m.acoesDe, { nome: p.name })} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pages > 1 && (
              <div className="mt-3 flex items-center justify-between">
                <button className="btn" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  {tl(m.anterior)}
                </button>
                <span className="tnum text-sm text-mute">
                  {tl(m.pagina, { a: page + 1, b: pages })}
                </span>
                <button className="btn" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>
                  {tl(m.proxima)}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <SellDialog
        open={!!sellTarget}
        account={sellTarget?.account ?? ""}
        target={sellTarget?.target ?? null}
        initialMode={sellTarget?.mode}
        onClose={() => setSellTarget(null)}
        onDone={(text) => {
          setNotice({ ok: true, text });
          refresh(800);
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        title={tl(m.venderTodoQ, { n: fmtInt(sellableOnline.length) })}
        busy={selling}
        onCancel={() => !selling && setConfirmOpen(false)}
        onConfirm={handleConfirmSell}
        confirmLabel={tl(m.venderNDepot, { n: fmtInt(sellableOnline.length) })}
        message={
          <>
            {tl(m.confirmResumo, { n: fmtInt(sellableOnline.length), contas: sellTargetSummary })}
            {account === "all" && offlineTargets.length > 0 && (
              <>
                <br />
                <br />
                {tl(m.confirmOfflineIgnoradas, { off: offlineTargets.map(nick).join(", ") })}
              </>
            )}
            <br />
            <br />
            {tl(m.confirmDicaUnico)}
            <br />
            <br />
            <b className="text-danger">{tl(m.irreversivel)}</b>
            {sellFailed && <div className="mt-2 text-danger">{sellFailed}</div>}
          </>
        }
      />
    </div>
  );
}
