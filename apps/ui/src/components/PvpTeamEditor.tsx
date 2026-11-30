import { AnimatePresence, motion } from "framer-motion";
import { useScrollLock } from "@/lib/scrollLock";
import { Loader2, RotateCcw, Save, Search, SlidersHorizontal, Trash2, Wand2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TypeChip } from "@/components/HuntRow";
import { Board, RosterCard, rangeLabel, type Placement } from "@/components/PvpBoard";
import { PokemonSheet } from "@/components/PokemonSheet";
import { PokemonSprite } from "@/components/Sprites";
import { ConfirmDialog } from "@/components/ui";
import { fillHouses, rangeBadge, TEAM_MAX, teamApi, type RosterPage, type RosterQuery, type RosterRow } from "@/lib/pvpTeam";
import { TYPE_NAME, TYPES } from "@/lib/typeChart";
import { usePref } from "@/lib/prefs";
import { msgs, useLocale, useT, type StrMsg } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";

const EASE = [0.22, 1, 0.36, 1] as const;
const PAGE = 60;
const DEFAULT_QUERY: RosterQuery = { q: "", tipo: "", iv: 0, shiny: false, local: "todos", ord: "poder" };
const ORDERS: [RosterQuery["ord"], StrMsg][] = [
  ["poder", { pt: "Poder na luta", en: "Battle power", es: "Poder en combate" }],
  ["nivel", { pt: "Nível", en: "Level", es: "Nivel" }],
  ["nota", { pt: "Nota", en: "Grade", es: "Nota" }],
  ["iv", { pt: "IV somado", en: "Total IV", es: "IV total" }],
  ["qualidade", { pt: "Qualidade", en: "Quality", es: "Calidad" }],
  ["pve", { pt: "Poder no PVE", en: "PvE power", es: "Poder en PvE" }],
];

const vagasMsg: StrMsg<{ n: number }> = {
  pt: (v) => `${v.n} vaga${v.n > 1 ? "s" : ""}`,
  en: (v) => `${v.n} slot${v.n > 1 ? "s" : ""}`,
  es: (v) => `${v.n} hueco${v.n > 1 ? "s" : ""}`,
};
const L = msgs({
  falhaEquipe: { pt: "Falha ao ler a equipe", en: "Failed to load the team", es: "Error al leer el equipo" },
  falhaPokemon: { pt: "Falha ao ler os Pokémon", en: "Failed to load Pokémon", es: "Error al leer los Pokémon" },
  cheia: { pt: "A equipe já tem {n} Pokémon. Tire um antes.", en: "The team already has {n} Pokémon. Remove one first.", es: "El equipo ya tiene {n} Pokémon. Quita uno antes." },
  falhaSalvar: { pt: "Não consegui salvar a equipe", en: "Couldn't save the team", es: "No pude guardar el equipo" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  autoPos: { pt: "Auto-posicionar", en: "Auto-place", es: "Autoposicionar" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  salvarEquipe: { pt: "Salvar equipe", en: "Save team", es: "Guardar equipo" },
  equipeSalva: { pt: "Equipe salva", en: "Team saved", es: "Equipo guardado" },
  equipeDe: { pt: "Equipe de PVP de {nick}", en: "{nick}'s PvP team", es: "Equipo de PvP de {nick}" },
  equipePvp: { pt: "Equipe de PVP", en: "PvP team", es: "Equipo de PvP" },
  fecharEditor: { pt: "Fechar o editor", en: "Close editor", es: "Cerrar el editor" },
  descartarTitulo: { pt: "Descartar alterações?", en: "Discard changes?", es: "¿Descartar cambios?" },
  descartarMsg: {
    pt: "Você editou a equipe sem salvar. Se fechar agora, as alterações serão perdidas.",
    en: "You edited the team without saving. If you close now, your changes will be lost.",
    es: "Editaste el equipo sin guardar. Si cierras ahora, se perderán los cambios.",
  },
  descartar: { pt: "Descartar", en: "Discard", es: "Descartar" },
  continuar: { pt: "Continuar editando", en: "Keep editing", es: "Seguir editando" },
  equipeLimpa: { pt: "Equipe limpa.", en: "Team cleared.", es: "Equipo limpiado." },
  precisaUm: { pt: "Adicione ao menos 1 Pokémon para salvar.", en: "Add at least 1 Pokémon to save.", es: "Agrega al menos 1 Pokémon para guardar." },
  desfazer: { pt: "Desfazer", en: "Undo", es: "Deshacer" },
  partes: { pt: "Partes do editor", en: "Editor sections", es: "Partes del editor" },
  tabuleiro: { pt: "Tabuleiro", en: "Board", es: "Tablero" },
  escolher: { pt: "Escolher Pokémon", en: "Choose Pokémon", es: "Elegir Pokémon" },
  tocarMover: { pt: "Toque numa casa para mover", en: "Tap a tile to move", es: "Toca una casilla para mover" },
  ficha: { pt: "Ficha", en: "Sheet", es: "Ficha" },
  tirar: { pt: "Tirar", en: "Remove", es: "Quitar" },
  cancelarSel: { pt: "Cancelar a seleção", en: "Cancel selection", es: "Cancelar la selección" },
  vazia: {
    pt: "Sua equipe está vazia. Abra “Escolher Pokémon” e toque em quem você quer levar.",
    en: "Your team is empty. Open “Choose Pokémon” and tap the ones you want to bring.",
    es: "Tu equipo está vacío. Abre “Elegir Pokémon” y toca a quien quieras llevar.",
  },
  tocarTrocar: { pt: "Toque num Pokémon e depois numa casa para mudar de lugar.", en: "Tap a Pokémon, then a tile to move it.", es: "Toca un Pokémon y luego una casilla para cambiarlo de lugar." },
  escolherVagas: { pt: "Escolher Pokémon ({vagas})", en: "Choose Pokémon ({vagas})", es: "Elegir Pokémon ({vagas})" },
  buscar: { pt: "Buscar por nome ou tipo", en: "Search by name or type", es: "Buscar por nombre o tipo" },
  filtros: { pt: "Filtros", en: "Filters", es: "Filtros" },
  soShiny: { pt: "Só shiny", en: "Shiny only", es: "Solo shiny" },
  deTotal: { pt: "{a} de {b}", en: "{a} of {b}", es: "{a} de {b}" },
  deTotalPk: { pt: "{a} de {b} Pokémon", en: "{a} of {b} Pokémon", es: "{a} de {b} Pokémon" },
  ondeEsta: { pt: "Onde está", en: "Location", es: "Dónde está" },
  todos: { pt: "Todos", en: "All", es: "Todos" },
  equipeHunt: { pt: "Equipe da hunt", en: "Hunt team", es: "Equipo de la hunt" },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  todosTipos: { pt: "Todos os tipos", en: "All types", es: "Todos los tipos" },
  ivMin: { pt: "IV mínimo", en: "Min. IV", es: "IV mínimo" },
  qualquer: { pt: "Qualquer", en: "Any", es: "Cualquiera" },
  ordenar: { pt: "Ordenar por", en: "Sort by", es: "Ordenar por" },
  carregandoCap: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  completa: { pt: "Equipe completa", en: "Team full", es: "Equipo completo" },
  carregando: { pt: "Carregando", en: "Loading", es: "Cargando" },
  nenhum: { pt: "Nenhum Pokémon com esses filtros.", en: "No Pokémon match these filters.", es: "Ningún Pokémon con esos filtros." },
  mais: { pt: "Mostrar mais", en: "Show more", es: "Mostrar más" },
  nivelMin: { pt: "{a}/{b} Pokémon · nível mín. {n}", en: "{a}/{b} Pokémon · min. level {n}", es: "{a}/{b} Pokémon · nivel mín. {n}" },
  poderLuta: { pt: "Poder na luta ", en: "Battle power ", es: "Poder en combate " },
  noTabuleiro: { pt: "{a}/{b} no tabuleiro", en: "{a}/{b} on the board", es: "{a}/{b} en el tablero" },
  ajuda: {
    pt: "Arraste um Pokémon da lista para uma casa, ou toque nele e depois na casa. Quem ficar sem casa é posicionado pelo alcance. Nível mínimo: {n}. A equipe é fechada antes da fila e não muda durante a partida.",
    en: "Drag a Pokémon from the list onto a tile, or tap it and then the tile. Anyone left without a tile is placed by range. Minimum level: {n}. The team is locked before the queue and doesn't change during the match.",
    es: "Arrastra un Pokémon de la lista a una casilla, o tócalo y luego la casilla. Quien quede sin casilla se coloca según el alcance. Nivel mínimo: {n}. El equipo se cierra antes de la cola y no cambia durante la partida.",
  },
});

export function PvpTeamEditor({ account, nick, levelMin, onClose, onSaved }: { account: number; nick: string; levelMin: number; onClose: () => void; onSaved: () => void }) {
  useScrollLock();
  const t = useT();
  const nf = new Intl.NumberFormat(useLocale());
  const [ids, setIds] = useState<number[]>([]);
  const [placement, setPlacement] = useState<Placement>({});
  const [members, setMembers] = useState<Map<number, RosterRow>>(new Map());
  const [query, setQuery] = useState<RosterQuery>(DEFAULT_QUERY);
  const [debounced, setDebounced] = useState<RosterQuery>(DEFAULT_QUERY);
  const [page, setPage] = useState<RosterPage | null>(null);
  const [items, setItems] = useState<RosterRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [sheet, setSheet] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [initial, setInitial] = useState("");
  const [view, setView] = usePref<"board" | "list">("pvp.time.visao", ["board", "list"], "board");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [clearedBackup, setClearedBackup] = useState<{ ids: number[]; placement: Placement } | null>(null);
  const reqId = useRef(0);

  const remember = useCallback((rows: RosterRow[]) => setMembers((m) => { const n = new Map(m); rows.forEach((r) => n.set(r.id, r)); return n; }), []);

  // equipe atual
  useEffect(() => {
    let live = true;
    teamApi.teamView(account).then((v) => {
      if (!live) return;
      remember(v.members);
      setIds(v.ids);
      const pl: Placement = {};
      v.ids.forEach((id) => (pl[id] = v.casas[String(id)]));
      setPlacement(pl);
      setInitial(JSON.stringify([v.ids, v.ids.map((id) => pl[id])]));
      setReady(true);
    }).catch((e) => live && setErr(e instanceof Error ? e.message : t(L.falhaEquipe)));
    return () => { live = false; };
  }, [account, remember]);

  // busca com atraso curto
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const loadList = useCallback(async (q: RosterQuery, offset: number) => {
    const id = ++reqId.current;
    setLoadingList(true);
    try {
      const p = await teamApi.roster(account, q, offset, PAGE);
      if (id !== reqId.current) return;
      setPage(p);
      remember(p.items);
      setItems((cur) => (offset === 0 ? p.items : [...cur, ...p.items]));
    } catch (e) {
      if (id === reqId.current) setErr(e instanceof Error ? e.message : t(L.falhaPokemon));
    } finally {
      if (id === reqId.current) setLoadingList(false);
    }
  }, [account, remember]);
  useEffect(() => { void loadList(debounced, 0); }, [debounced, loadList]);

  const dirty = ready && JSON.stringify([ids, ids.map((id) => placement[id])]) !== initial;
  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  };

  useEscape(requestClose, !sheet && !confirmClose && !saving);

  const rangeOf = (id: number) => members.get(id)?.range ?? 1;
  const auto = useCallback((list: number[], keep: Placement = {}) => {
    const houses = fillHouses(list.map((id) => keep[id]), list.map(rangeOf));
    const pl: Placement = {};
    list.forEach((id, i) => (pl[id] = houses[i]));
    return pl;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [members]);

  const add = (id: number, house?: number) => {
    setErr("");
    setClearedBackup(null);
    if (ids.includes(id)) return;
    if (ids.length >= TEAM_MAX) return setErr(t(L.cheia, { n: TEAM_MAX }));
    const list = [...ids, id];
    const keep: Placement = { ...placement };
    if (house != null && !Object.values(placement).includes(house)) keep[id] = house;
    setIds(list);
    setPlacement(auto(list, keep));
  };
  const remove = (id: number) => {
    const list = ids.filter((x) => x !== id);
    const pl = { ...placement };
    delete pl[id];
    setIds(list);
    setPlacement(pl);
    setSelected((s) => (s === id ? null : s));
    setErr("");
  };
  const toggle = (id: number) => (ids.includes(id) ? remove(id) : add(id));

  const moveTo = (id: number, house: number) => {
    const other = ids.find((x) => x !== id && placement[x] === house);
    setPlacement((pl) => {
      const n = { ...pl };
      if (other != null) n[other] = pl[id];
      n[id] = house;
      return n;
    });
  };
  const onTileClick = (house: number) => {
    const here = ids.find((x) => placement[x] === house);
    if (selected == null) {
      if (here != null) setSelected(here);
      return;
    }
    if (here === selected) return setSelected(null);
    moveTo(selected, house);
    setSelected(null);
  };
  const onDropTile = (house: number, payload: string) => {
    const [kind, raw] = payload.split(":");
    const id = Number(raw);
    if (!Number.isFinite(id)) return;
    if (kind === "tile") return moveTo(id, house);
    if (kind !== "pk") return;
    const here = ids.find((x) => placement[x] === house);
    if (ids.includes(id)) return moveTo(id, house);
    if (here != null) {                        // solta em cima de outro: troca o Pokémon daquela casa
      setClearedBackup(null);
      const list = ids.map((x) => (x === here ? id : x));
      const keep: Placement = { ...placement, [id]: house };
      delete keep[here];
      setIds(list);
      setPlacement(auto(list, keep));
      return;
    }
    add(id, house);
  };

  const clearTeam = () => {
    if (ids.length === 0) return;
    setClearedBackup({ ids: [...ids], placement: { ...placement } });
    setIds([]);
    setPlacement({});
    setSelected(null);
    setErr("");
  };
  const undoClear = () => {
    if (!clearedBackup) return;
    setIds(clearedBackup.ids);
    setPlacement(clearedBackup.placement);
    setClearedBackup(null);
    setErr("");
  };

  const power = ids.reduce((s, id) => s + (members.get(id)?.pvpPower ?? 0), 0);

  const save = async () => {
    setSaving(true);
    setErr("");
    try {
      await teamApi.save(account, ids, Object.fromEntries(ids.map((id) => [String(id), placement[id]])));
      setClearedBackup(null);
      onSaved();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : t(L.falhaSalvar));
    } finally {
      setSaving(false);
    }
  };

  const set = <K extends keyof RosterQuery>(k: K, v: RosterQuery[K]) => setQuery((q) => ({ ...q, [k]: v }));
  const field = "field !h-9 min-w-0 text-sm";
  const team = ids.map((id) => members.get(id)).filter((m): m is RosterRow => !!m);
  const byRange = [1, 2, 3, 4].map((r) => ({ r, n: team.filter((m) => m.range === r).length })).filter((x) => x.n > 0);
  const typeCount = new Map<string, number>();
  team.forEach((m) => m.types.forEach((ty) => typeCount.set(ty, (typeCount.get(ty) ?? 0) + 1)));
  const typeList = [...typeCount.entries()].sort((a, b) => b[1] - a[1]);
  const sel = selected != null ? members.get(selected) : undefined;

  const activeFilters = (query.local !== "todos" ? 1 : 0) + (query.tipo ? 1 : 0) + (query.iv ? 1 : 0) + (query.ord !== "poder" ? 1 : 0) + (query.shiny ? 1 : 0);
  const full = ids.length >= TEAM_MAX;

  const teamStrip = (
    <ul className="grid min-w-0 flex-1 grid-cols-5 gap-1.5" aria-label={t(L.equipe)}>
      {Array.from({ length: TEAM_MAX }, (_, i) => {
        const m = team[i];
        if (!m) return <li key={i} className="min-h-12 rounded-lg border border-dashed border-line" />;
        const on = selected === m.id;
        return (
          <li key={m.id} className="relative min-w-0">
            <button type="button" onClick={() => setSelected(on ? null : m.id)} aria-pressed={on} className={`flex h-full w-full flex-col items-center gap-0.5 rounded-lg border px-1 py-1 text-center transition-colors sm:flex-row sm:gap-1.5 sm:px-1.5 sm:text-left ${on ? "border-brand bg-brand/10" : "border-transparent bg-raised/60 hover:bg-raised"}`}>
              <span className="pointer-events-none shrink-0"><PokemonSprite looktype={m.looktype} size={34} /></span>
              <span className="min-w-0">
                <span className="hidden truncate text-xs font-semibold leading-tight sm:block">{m.name}</span>
                <span className="tnum block truncate text-[11px] font-semibold leading-tight text-[#c89bff]">⚔ {nf.format(m.pvpPower)}</span>
              </span>
              <span className="absolute bottom-0.5 left-0.5 text-[10px] leading-none" aria-hidden>{rangeBadge(m.range)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
  const rangeChips = byRange.map(({ r, n }) => (
    <span key={r} className="tnum inline-flex items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-xs font-medium" title={rangeLabel(r)}>{r > 1 ? `${r}🏹` : "🗡️"} {n}</span>
  ));
  const typeChips = <span className="flex flex-wrap gap-1">{typeList.map(([ty, n]) => <TypeChip key={ty} type={ty} mult={n > 1 ? n : undefined} />)}</span>;
  const tools = (
    <>
      <button type="button" className="btn" disabled={ids.length === 0 || saving} onClick={() => setPlacement(auto(ids))}><Wand2 className="size-4" aria-hidden /> {t(L.autoPos)}</button>
      <button type="button" className="btn" disabled={ids.length === 0 || saving} onClick={clearTeam}><Trash2 className="size-4" aria-hidden /> {t(L.limpar)}</button>
    </>
  );
  const saveBtn = (cls = "") => (
    <button type="button" className={`btn ${cls}`} data-active={dirty || saving} disabled={saving || ids.length === 0 || !dirty} onClick={() => void save()}>
      {saving ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Save className="size-4" aria-hidden />} {dirty || saving ? t(L.salvarEquipe) : t(L.equipeSalva)}
    </button>
  );
  const errBox = (
    <AnimatePresence>
      {err && <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-2 rounded-md bg-danger/10 px-2 py-1 text-xs text-danger" role="alert">{err}</motion.p>}
    </AnimatePresence>
  );
  const tabCls = (on: boolean) => `flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-semibold transition-colors ${on ? "bg-raised text-fg" : "text-mute hover:text-fg"}`;
  const vagas = TEAM_MAX - ids.length;

  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-0 backdrop-blur-sm sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="presentation">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t(L.equipeDe, { nick })}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE }}
        className="dialog flex h-[100dvh] w-full max-w-[1400px] flex-col overflow-hidden rounded-none sm:h-[96dvh] sm:rounded-card"
      >
        <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-2 sm:px-4">
          <h2 className="min-w-0 truncate text-base font-bold sm:text-lg">
            {t(L.equipePvp)} <span className="font-medium text-mute">· {nick}</span>
          </h2>
          <button type="button" className="btn" onClick={requestClose} disabled={saving} aria-label={t(L.fecharEditor)}><X className="size-4" aria-hidden /></button>
        </header>

        <div className="flex gap-1 border-b border-line bg-tile p-1.5 lg:hidden" role="tablist" aria-label={t(L.partes)}>
          <button type="button" role="tab" aria-selected={view === "board"} className={tabCls(view === "board")} onClick={() => setView("board")}>
            {t(L.tabuleiro)} <span className="tnum rounded-full bg-void/40 px-1.5 text-xs">{ids.length}/{TEAM_MAX}</span>
          </button>
          <button type="button" role="tab" aria-selected={view === "list"} className={tabCls(view === "list")} onClick={() => setView("list")}>
            {t(L.escolher)} {page && <span className="tnum rounded-full bg-void/40 px-1.5 text-xs">{nf.format(page.total)}</span>}
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-3 overflow-y-auto p-3 sm:p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:overflow-hidden">
          <div className={`${view === "board" ? "block" : "hidden"} relative min-w-0 lg:block lg:min-h-0`}>
            {sel ? (
              <div className="mb-2 flex items-center gap-2 rounded-lg border border-brand/40 bg-raised px-2 py-1.5 lg:absolute lg:inset-x-3 lg:top-3 lg:z-20 lg:mb-0 lg:bg-raised/95" role="status">
                <span className="pointer-events-none shrink-0"><PokemonSprite looktype={sel.looktype} size={30} /></span>
                <span className="min-w-0 flex-1 text-sm font-semibold leading-tight">
                  <span className="block truncate">{sel.name}</span>
                  <span className="block text-[11px] font-medium text-mute">{t(L.tocarMover)}</span>
                </span>
                <button type="button" className="btn !px-2 !py-1 text-xs" onClick={() => setSheet(sel.id)}>{t(L.ficha)}</button>
                <button type="button" className="btn !px-2 !py-1 text-xs" onClick={() => remove(sel.id)}>{t(L.tirar)}</button>
                <button type="button" className="btn !px-2 !py-1" onClick={() => setSelected(null)} aria-label={t(L.cancelarSel)}><X className="size-3.5" aria-hidden /></button>
              </div>
            ) : (
              <p className="mb-2 flex min-h-[3.4rem] items-center text-xs text-mute lg:hidden">
                {ids.length === 0 ? t(L.vazia) : t(L.tocarTrocar)}
              </p>
            )}
            <Board ids={ids} placement={placement} members={members} selected={selected} onTileClick={onTileClick} onDropTile={onDropTile} onRemove={remove} onInfo={setSheet} />

            <div className="mt-3 space-y-2 lg:hidden">
              <div className="flex flex-wrap items-center gap-1.5">
                {rangeChips}
                {typeChips}
              </div>
              <div className="flex">{teamStrip}</div>
              <div className="flex flex-wrap gap-2">{tools}</div>
              {vagas > 0 && <button type="button" className="btn w-full justify-center" onClick={() => setView("list")}><Search className="size-4" aria-hidden /> {t(L.escolherVagas, { vagas: t(vagasMsg, { n: vagas }) })}</button>}
            </div>
          </div>

          <div className={`${view === "list" ? "flex" : "hidden"} min-w-0 flex-col gap-2 lg:flex lg:min-h-0`}>
            <div className="sticky top-[-0.75rem] z-10 -mx-3 -mt-3 space-y-2 bg-surface px-3 pb-2 pt-3 sm:-mx-4 sm:-mt-4 sm:px-4 sm:pt-4 lg:static lg:m-0 lg:bg-transparent lg:p-0">
              <div className="flex items-center gap-2">
                <label className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden />
                  <input className={`${field} w-full !pl-8`} placeholder={t(L.buscar)} aria-label={t(L.buscar)} value={query.q} onChange={(e) => set("q", e.target.value)} />
                </label>
                <button type="button" className="btn relative !h-9 shrink-0 lg:hidden" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((o) => !o)}>
                  <SlidersHorizontal className="size-4" aria-hidden /> {t(L.filtros)}
                  {activeFilters > 0 && <span className="tnum absolute -right-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full bg-brand text-[10px] font-semibold text-void">{activeFilters}</span>}
                </button>
                <label className="hidden shrink-0 items-center gap-1.5 text-xs font-semibold text-mute lg:flex">
                  <input type="checkbox" checked={query.shiny} onChange={(e) => set("shiny", e.target.checked)} className="size-4 accent-[#b66bff]" /> {t(L.soShiny)}
                </label>
                <div className="tnum hidden shrink-0 text-right text-[11px] text-mute lg:block" aria-live="polite">{page ? t(L.deTotal, { a: nf.format(page.total), b: nf.format(page.owned) }) : "…"}</div>
              </div>
              <div className={`${filtersOpen ? "grid" : "hidden"} grid-cols-2 gap-2 sm:grid-cols-4 lg:grid`}>
                <label className="min-w-0 text-xs font-medium text-mute">{t(L.ondeEsta)}
                  <select className={`${field} mt-0.5 w-full`} value={query.local} onChange={(e) => set("local", e.target.value as RosterQuery["local"])}>
                    <option value="todos">{t(L.todos)}</option><option value="equipe">{t(L.equipeHunt)}</option><option value="colecao">{t(L.colecao)}</option>
                  </select>
                </label>
                <label className="min-w-0 text-xs font-medium text-mute">{t(L.tipo)}
                  <select className={`${field} mt-0.5 w-full`} value={query.tipo} onChange={(e) => set("tipo", e.target.value)}>
                    <option value="">{t(L.todosTipos)}</option>{TYPES.map((ty) => <option key={ty} value={ty}>{t(TYPE_NAME[ty]!)}</option>)}
                  </select>
                </label>
                <label className="min-w-0 text-xs font-medium text-mute">{t(L.ivMin)}
                  <input className={`${field} mt-0.5 w-full`} inputMode="numeric" placeholder={t(L.qualquer)} value={query.iv || ""} onChange={(e) => set("iv", Math.max(0, Math.min(192, Number(e.target.value.replace(/\D/g, "")) || 0)))} />
                </label>
                <label className="min-w-0 text-xs font-medium text-mute">{t(L.ordenar)}
                  <select className={`${field} mt-0.5 w-full`} value={query.ord} onChange={(e) => set("ord", e.target.value as RosterQuery["ord"])}>
                    {ORDERS.map(([v, l]) => <option key={v} value={v}>{t(l)}</option>)}
                  </select>
                </label>
                <label className="col-span-2 flex items-center gap-2 text-xs font-semibold text-mute sm:col-span-4 lg:hidden">
                  <input type="checkbox" checked={query.shiny} onChange={(e) => set("shiny", e.target.checked)} className="size-4 accent-[#b66bff]" /> {t(L.soShiny)}
                </label>
              </div>
              <div className="tnum flex items-center justify-between text-[11px] text-mute lg:hidden" aria-live="polite">
                <span>{page ? t(L.deTotalPk, { a: nf.format(page.total), b: nf.format(page.owned) }) : t(L.carregandoCap)}</span>
                <span className={full ? "font-semibold text-brand" : ""}>{full ? t(L.completa) : t(vagasMsg, { n: vagas })}</span>
              </div>
            </div>
            <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
              <div className="grid grid-cols-1 gap-2 min-[560px]:grid-cols-2 lg:min-[560px]:grid-cols-1 2xl:grid-cols-2">
                {items.map((r) => <RosterCard key={r.id} r={{ ...r, inTeam: ids.includes(r.id) ? true : r.inTeam }} picked={ids.includes(r.id)} onToggle={() => toggle(r.id)} onInfo={() => setSheet(r.id)} />)}
              </div>
              {loadingList && <div className="flex justify-center py-4 text-mute"><Loader2 className="size-5 animate-spin" aria-label={t(L.carregando)} /></div>}
              {!loadingList && page && items.length === 0 && <p className="py-8 text-center text-sm text-mute">{t(L.nenhum)}</p>}
              {page && items.length < page.total && !loadingList && <button type="button" className="btn mx-auto mt-3 flex" onClick={() => void loadList(debounced, items.length)}>{t(L.mais)}</button>}
            </div>
          </div>
        </div>

        <footer className="border-t border-line bg-tile px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] sm:px-4">
          {/* celular: só o essencial; o resto fica na aba Tabuleiro */}
          <div className="flex items-center gap-2 lg:hidden">
            <div className="min-w-0 flex-1 leading-tight">
              <div className="tnum truncate font-display text-base font-bold text-[#c89bff]">⚔ {nf.format(power)}</div>
              <div className="tnum text-[11px] text-mute">{t(L.nivelMin, { a: ids.length, b: TEAM_MAX, n: levelMin })}</div>
            </div>
            {saveBtn("!min-h-11 shrink-0")}
          </div>
          {/* computador: equipe, alcances e ações completas */}
          <div className="hidden lg:block">
            <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="tnum"><span className="text-xs font-medium text-mute">{t(L.poderLuta)}</span><b className="font-semibold text-[#c89bff]">⚔ {nf.format(power)}</b></span>
              {rangeChips}
              <span className="tnum text-xs text-mute">{t(L.noTabuleiro, { a: ids.length, b: TEAM_MAX })}</span>
              {typeChips}
            </div>
            <div className="flex flex-wrap items-stretch gap-2">
              <div className="flex min-w-[16rem] flex-1">{teamStrip}</div>
              <div className="ml-auto flex flex-wrap items-center gap-2">{tools}{saveBtn()}</div>
            </div>
          </div>
          <AnimatePresence>
            {clearedBackup && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand/30 bg-brand/10 px-2.5 py-1.5 text-xs"
                role="status"
              >
                <span className="text-fg">
                  {t(L.equipeLimpa)} {ids.length === 0 && <span className="text-mute">{t(L.precisaUm)}</span>}
                </span>
                <button type="button" className="btn !min-h-8 !px-2.5 !py-1 !text-xs" onClick={undoClear}>
                  <RotateCcw className="size-3.5" aria-hidden /> {t(L.desfazer)}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
          {errBox}
          <p className="mt-1.5 hidden text-[11px] text-mute lg:block">{t(L.ajuda, { n: levelMin })}</p>
        </footer>
      </motion.div>
      <AnimatePresence>{sheet != null && <PokemonSheet source={{ kind: "own", account, id: sheet }} onClose={() => setSheet(null)} />}</AnimatePresence>
      {typeof document !== "undefined" &&
        createPortal(
          <div className="relative z-[60]" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            <ConfirmDialog
              open={confirmClose}
              danger
              title={t(L.descartarTitulo)}
              message={t(L.descartarMsg)}
              confirmLabel={t(L.descartar)}
              cancelLabel={t(L.continuar)}
              onCancel={() => setConfirmClose(false)}
              onConfirm={() => {
                setConfirmClose(false);
                onClose();
              }}
            />
          </div>,
          document.body,
        )}
    </motion.div>
  );
}
