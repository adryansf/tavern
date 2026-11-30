import { ArchiveRestore, BookmarkCheck, Check, ChevronDown, Filter, Loader2, Lock, LockOpen, Search, Sparkles, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PokemonSelos, SelosLegendButton } from "@/components/PokemonSelos";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { ConfirmDialog } from "@/components/ui";
import { Tabs } from "@/components/market/shared";
import { actions } from "@/lib/actions";
import { usePokemons } from "@/lib/api";
import { msgs, useT, type StrMsg } from "@/lib/i18n";
import { usePref } from "@/lib/prefs";
import { accountNumber, sheetTrigger, useSheet } from "@/lib/sheet";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { TYPE_NAME } from "@/lib/typeChart";
import type { AutoColecaoRule, PokemonRow } from "@/lib/types";
import { fmtDec, fmtInt } from "@/lib/utils";

const m = msgs({
  ativo: { pt: "Ativo", en: "On", es: "Activo" },
  desligado: { pt: "Desligado", en: "Off", es: "Desactivado" },
  ativoBadge: { pt: "Ativo", en: "Active", es: "Activo" },
  nenhumaOnline: { pt: "Nenhuma conta online para aplicar.", en: "No online accounts to apply to.", es: "Ninguna cuenta online para aplicar." },
  salvoTodas: {
    pt: "Auto-Coleção salvo e aplicado em {n} conta(s) online!",
    en: "Auto-Collection saved and applied to {n} online account(s)!",
    es: "¡Auto-Colección guardada y aplicada en {n} cuenta(s) online!",
  },
  selecione: { pt: "Selecione uma conta.", en: "Select an account.", es: "Selecciona una cuenta." },
  salvoEm: { pt: "Auto-Coleção salvo em {nick}!", en: "Auto-Collection saved on {nick}!", es: "¡Auto-Colección guardada en {nick}!" },
  erroSalvar: { pt: "Erro ao salvar Auto-Coleção.", en: "Error saving Auto-Collection.", es: "Error al guardar la Auto-Colección." },
  naColecao: { pt: "Na coleção", en: "In collection", es: "En la colección" },
  noDepot: { pt: "No Depot", en: "In Depot", es: "En el Depot" },
  naEquipe: { pt: "Na equipe", en: "In team", es: "En el equipo" },
  criterios: { pt: "Critérios do Auto-Coleção", en: "Auto-Collection criteria", es: "Criterios de la Auto-Colección" },
  criteriosDesc: {
    pt: "Pokémon capturados que atenderem a qualquer critério ativo vão direto para a Coleção (protegidos de venda).",
    en: "Caught Pokémon that meet any active criterion go straight to the Collection (protected from selling).",
    es: "Los Pokémon capturados que cumplan cualquier criterio activo van directo a la Colección (protegidos de venta).",
  },
  regrasDe: { pt: "Regras de: {nick}", en: "Rules for: {nick}", es: "Reglas de: {nick}" },
  regrasBaseTodas: {
    pt: "Regras de: Todas as contas (base: {nick})",
    en: "Rules for: All accounts (base: {nick})",
    es: "Reglas de: Todas las cuentas (base: {nick})",
  },
  nenhumaRegraAtiva: { pt: "Nenhum critério ativo", en: "No active criteria", es: "Ningún criterio activo" },
  naoSalvo: { pt: "Alterações não salvas", en: "Unsaved changes", es: "Cambios sin guardar" },
  descartar: { pt: "Descartar", en: "Discard", es: "Descartar" },
  trocarContaTitulo: { pt: "Descartar alterações nas regras?", en: "Discard rule changes?", es: "¿Descartar cambios en las reglas?" },
  trocarContaMsg: {
    pt: (v: { antiga: string; nova: string }) => (
      <>
        Você editou as regras de <b className="text-fg">{v.antiga}</b> sem salvar. Ao trocar para <b className="text-fg">{v.nova}</b>,
        deseja descartar o rascunho ou mantê-lo para salvar na nova conta?
      </>
    ),
    en: (v: { antiga: string; nova: string }) => (
      <>
        You edited the rules for <b className="text-fg">{v.antiga}</b> without saving. Switching to <b className="text-fg">{v.nova}</b>:
        discard your draft or keep it to save on the new account?
      </>
    ),
    es: (v: { antiga: string; nova: string }) => (
      <>
        Editaste las reglas de <b className="text-fg">{v.antiga}</b> sin guardar. Al cambiar a <b className="text-fg">{v.nova}</b>,
        ¿deseas descartar el borrador o mantenerlo para guardarlo en la nueva cuenta?
      </>
    ),
  },
  descartarCarregar: { pt: "Descartar e carregar", en: "Discard & load", es: "Descartar y cargar" },
  manterRascunho: { pt: "Manter rascunho", en: "Keep draft", es: "Mantener borrador" },
  ocultar: { pt: "Ocultar", en: "Hide", es: "Ocultar" },
  configurar: { pt: "Configurar", en: "Configure", es: "Configurar" },
  lendLabel: { pt: "Lendário / Mítico", en: "Legendary / Mythical", es: "Legendario / Mítico" },
  lendCurto: { pt: "Lendário", en: "Legendary", es: "Legendario" },
  lendHint: { pt: "Guarda automaticamente lendários e míticos", en: "Automatically keeps legendaries and mythicals", es: "Guarda automáticamente legendarios y míticos" },
  shinyHint: { pt: "Guarda automaticamente qualquer Pokémon Shiny", en: "Automatically keeps any shiny Pokémon", es: "Guarda automáticamente cualquier Pokémon shiny" },
  potencialLabel: { pt: "Potencial", en: "Potential", es: "Potencial" },
  potencialHint: { pt: "Guarda Pokémon marcados com potencial alto", en: "Keeps Pokémon marked with high potential", es: "Guarda Pokémon marcados con potencial alto" },
  potLabel: { pt: "Potência mínima", en: "Minimum potency", es: "Potencia mínima" },
  potHint: { pt: "Guarda se potência ≥ escolhida", en: "Keeps if potency ≥ selected", es: "Guarda si la potencia ≥ elegida" },
  qualLabel: { pt: "Qualidade mínima", en: "Minimum quality", es: "Calidad mínima" },
  qualHint: { pt: "Guarda se qualidade ≥ escolhida", en: "Keeps if quality ≥ selected", es: "Guarda si la calidad ≥ elegida" },
  notaLabel: { pt: "Nota mínima", en: "Minimum score", es: "Nota mínima" },
  notaHint: { pt: "Guarda se nota geral ≥ valor (0 a 10)", en: "Keeps if overall score ≥ value (0 to 10)", es: "Guarda si la nota general ≥ valor (0 a 10)" },
  notaGe: { pt: "Nota ≥ {n}", en: "Score ≥ {n}", es: "Nota ≥ {n}" },
  ivLabel: { pt: "IV mínimo por atributo", en: "Minimum IV per stat", es: "IV mínimo por atributo" },
  ivCurto: { pt: "IV mínimo", en: "Min IV", es: "IV mínimo" },
  ivHint: {
    pt: "Só guarda se TODOS os atributos atingirem o piso definido (1 a 32; 1 = ignora o atributo)",
    en: "Only keeps if ALL stats reach the set floor (1 to 32; 1 = ignore the stat)",
    es: "Solo guarda si TODOS los atributos alcanzan el mínimo definido (1 a 32; 1 = ignora el atributo)",
  },
  contaOffline: {
    pt: "Conta {nick} está offline — conecte para salvar no jogo.",
    en: "Account {nick} is offline — connect it to save in the game.",
    es: "La cuenta {nick} está offline — conéctala para guardar en el juego.",
  },
  editando: {
    pt: (v: { nick: string }) => <>Editando regras de <b className="text-fg">{v.nick}</b></>,
    en: (v: { nick: string }) => <>Editing rules for <b className="text-fg">{v.nick}</b></>,
    es: (v: { nick: string }) => <>Editando reglas de <b className="text-fg">{v.nick}</b></>,
  },
  salvarEm: { pt: "Salvar em {nick}", en: "Save on {nick}", es: "Guardar en {nick}" },
  conta: { pt: "conta", en: "account", es: "cuenta" },
  aplicarTodas: { pt: "Aplicar em todas online", en: "Apply to all online", es: "Aplicar en todas las online" },
  filtrarLocal: { pt: "Filtrar por local", en: "Filter by location", es: "Filtrar por ubicación" },
  tabTodos: { pt: "Todos ({n})", en: "All ({n})", es: "Todos ({n})" },
  tabEquipe: { pt: "Equipe ({n})", en: "Team ({n})", es: "Equipo ({n})" },
  tabDepot: { pt: "Depot ({n})", en: "Depot ({n})", es: "Depot ({n})" },
  tabColecao: { pt: "Coleção ({n})", en: "Collection ({n})", es: "Colección ({n})" },
  nomeOuTipo: { pt: "Nome ou tipo", en: "Name or type", es: "Nombre o tipo" },
  buscarPokemon: { pt: "Buscar Pokémon por nome ou tipo", en: "Search Pokémon by name or type", es: "Buscar Pokémon por nombre o tipo" },
  ordenarPor: { pt: "Ordenar", en: "Sort", es: "Ordenar" },
  deTotal: { pt: "{a} de {b} Pokémon", en: "{a} of {b} Pokémon", es: "{a} de {b} Pokémon" },
  erroCarregar: { pt: "Erro ao carregar Pokémon: {e}", en: "Error loading Pokémon: {e}", es: "Error al cargar Pokémon: {e}" },
  carregando: { pt: "Carregando Pokémon…", en: "Loading Pokémon…", es: "Cargando Pokémon…" },
  nenhumColecao: {
    pt: "Nenhum Pokémon encontrado na Coleção com estes filtros.",
    en: "No Pokémon found in the Collection with these filters.",
    es: "Ningún Pokémon encontrado en la Colección con estos filtros.",
  },
  nenhum: { pt: "Nenhum Pokémon encontrado.", en: "No Pokémon found.", es: "Ningún Pokémon encontrado." },
  abrirFicha: { pt: "Abrir a ficha de {nome}", en: "Open {nome}'s details", es: "Abrir la ficha de {nome}" },
  nv: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  depot: { pt: "Depot", en: "Depot", es: "Depot" },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
  contaOff: { pt: "Conta offline", en: "Account offline", es: "Cuenta offline" },
  moverDepot: { pt: "Mover p/ Depot", en: "Move to Depot", es: "Mover al Depot" },
  moverColecao: { pt: "Mover p/ Coleção", en: "Move to Collection", es: "Mover a Colección" },
  foiColecao: { pt: "{nome} foi para a Coleção.", en: "{nome} moved to the Collection.", es: "{nome} pasó a la Colección." },
  foiDepot: { pt: "{nome} foi para o Depot.", en: "{nome} moved to the Depot.", es: "{nome} pasó al Depot." },
  erroMover: { pt: "Não foi possível mover {nome}.", en: "Couldn't move {nome}.", es: "No se pudo mover a {nome}." },
  confirmDepotTitulo: { pt: "Mover {nome} para o Depot?", en: "Move {nome} to the Depot?", es: "¿Mover a {nome} al Depot?" },
  confirmDepotMsg: {
    pt: (v: { nome: string }) => (
      <>
        <b className="text-fg">{v.nome}</b> sairá da Coleção e perderá a proteção. Ele passará a poder ser vendido pelo{" "}
        <b className="text-fg">“Vender Depot”</b> (venda em massa ao NPC) ou individualmente.
      </>
    ),
    en: (v: { nome: string }) => (
      <>
        <b className="text-fg">{v.nome}</b> will leave the Collection and lose protection. It will become sellable via{" "}
        <b className="text-fg">“Sell Depot”</b> (bulk NPC sale) or individually.
      </>
    ),
    es: (v: { nome: string }) => (
      <>
        <b className="text-fg">{v.nome}</b> saldrá de la Colección y perderá la protección. Pasará a poder venderse con{" "}
        <b className="text-fg">“Vender Depot”</b> (venta masiva al NPC) o individualmente.
      </>
    ),
  },
  mostrarMais: { pt: "Mostrar mais ({n} restantes)", en: "Show more ({n} left)", es: "Mostrar más ({n} restantes)" },
});

type LocalFilter = "todos" | "equipe" | "depot" | "colecao";
type SortKey = "power" | "level" | "grade" | "quality" | "potency" | "iv" | "recent" | "name";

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

const IV_STATS: { key: "hp" | "atk" | "def" | "spAtk" | "spDef" | "speed"; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "atk", label: "ATK" },
  { key: "def", label: "DEF" },
  { key: "spAtk", label: "SP.ATK" },
  { key: "spDef", label: "SP.DEF" },
  { key: "speed", label: "SPD" },
];

const POT_OPTIONS = [2, 3, 4, 5] as const;
const QUAL_OPTIONS = [1.1, 1.3, 1.5, 1.6] as const;

const DEFAULT_RULE: AutoColecaoRule = {
  lendario: { on: true },
  shiny: { on: true },
  pot: { on: true, min: 4 },
  qual: { on: false, min: 1.5 },
  iv: { on: false, min: { hp: 1, atk: 1, def: 1, spAtk: 1, spDef: 1, speed: 1 } },
  nota: { on: false, min: 3.5 },
  potencial: { on: false },
};

function cloneRule(r?: AutoColecaoRule | null): AutoColecaoRule {
  const base = r ?? DEFAULT_RULE;
  return {
    lendario: { on: Boolean(base.lendario?.on) },
    shiny: { on: Boolean(base.shiny?.on) },
    pot: { on: Boolean(base.pot?.on), min: Number(base.pot?.min ?? 4) },
    qual: { on: Boolean(base.qual?.on), min: Number(base.qual?.min ?? 1.5) },
    iv: {
      on: Boolean(base.iv?.on),
      min: {
        hp: Math.max(1, Math.min(32, Number(base.iv?.min?.hp ?? 1))),
        atk: Math.max(1, Math.min(32, Number(base.iv?.min?.atk ?? 1))),
        def: Math.max(1, Math.min(32, Number(base.iv?.min?.def ?? 1))),
        spAtk: Math.max(1, Math.min(32, Number(base.iv?.min?.spAtk ?? 1))),
        spDef: Math.max(1, Math.min(32, Number(base.iv?.min?.spDef ?? 1))),
        speed: Math.max(1, Math.min(32, Number(base.iv?.min?.speed ?? 1))),
      },
    },
    nota: { on: Boolean(base.nota?.on), min: Number(base.nota?.min ?? 3.5) },
    potencial: { on: Boolean(base.potencial?.on) },
  };
}

const ruleKey = (r?: AutoColecaoRule | null) => JSON.stringify(cloneRule(r));

function localOf(p: PokemonRow): "equipe" | "colecao" | "depot" {
  if (p.slot !== null || p.active) return "equipe";
  return p.inCollection ? "colecao" : "depot";
}

const WHERE_TONE: Record<"equipe" | "colecao" | "depot", string> = {
  equipe: "bg-brand/15 text-brand",
  depot: "bg-surface text-mute",
  colecao: "bg-info/10 text-info",
};

function RuleToggle({
  label,
  hint,
  on,
  onToggle,
  children,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}) {
  const t = useT();
  return (
    <div className={`tile p-3 transition-colors ${on ? "" : "!bg-tile/50"}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className={`text-sm font-semibold ${on ? "text-fg" : "text-mute"}`}>{label}</div>
          {hint && <div className="mt-0.5 text-xs text-mute">{hint}</div>}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          onClick={onToggle}
          className="flex shrink-0 items-center gap-2 rounded-full py-0.5 pl-1 transition-colors"
        >
          <span className={`text-xs font-semibold ${on ? "text-success" : "text-mute"}`}>
            {on ? t(m.ativo) : t(m.desligado)}
          </span>
          <span
            aria-hidden
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
              on ? "bg-success" : "bg-line-strong"
            }`}
          >
            <span
              className={`size-4 rounded-full bg-void shadow transition-transform ${
                on ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </span>
        </button>
      </div>
      {children && <div className={`mt-2.5 transition-opacity ${on ? "" : "opacity-50"}`}>{children}</div>}
    </div>
  );
}

export function CollectionView({ account }: { account: string }) {
  const t = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const openSheet = useSheet();

  const [refreshNonce, setRefreshNonce] = useState(0);
  const { rows, error } = usePokemons(account, refreshNonce);

  // Conta alvo amarrada ao seletor do topo: se estiver em "all", usa a 1ª online ou 1ª da lista como base.
  const effectiveRuleAccId = useMemo(() => {
    if (account !== "all" && accounts[account]) return account;
    return ids.find((i) => accounts[i]?.status === "online") ?? ids[0] ?? "";
  }, [account, accounts, ids]);

  const [editingAccId, setEditingAccId] = useState<string>(effectiveRuleAccId);
  const ruleAcc = effectiveRuleAccId ? accounts[effectiveRuleAccId] : undefined;
  const serverRuleJson = ruleKey(ruleAcc?.automation?.autoColecao);

  const [draft, setDraft] = useState<AutoColecaoRule>(() => cloneRule(ruleAcc?.automation?.autoColecao));
  const [baseRuleJson, setBaseRuleJson] = useState<string>(() => serverRuleJson);
  const [pendingSwitchAccId, setPendingSwitchAccId] = useState<string | null>(null);
  const [savingRule, setSavingRule] = useState<false | "one" | "all">(false);
  const [ruleMsg, setRuleMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [rulesPref, setRulesPref] = usePref<"open" | "closed">("colecao.regras", ["open", "closed"], "closed");
  const rulesOpen = rulesPref === "open";

  const isDirty = JSON.stringify(draft) !== baseRuleJson;

  // Protege edições não salvas ao trocar a conta no seletor do topo; sem alterações, acompanha o servidor.
  useEffect(() => {
    if (effectiveRuleAccId !== editingAccId) {
      if (!isDirty) {
        setEditingAccId(effectiveRuleAccId);
        setDraft(cloneRule(ruleAcc?.automation?.autoColecao));
        setBaseRuleJson(serverRuleJson);
        setPendingSwitchAccId(null);
      } else {
        setPendingSwitchAccId(effectiveRuleAccId);
      }
      return;
    }
    if (!isDirty && serverRuleJson !== baseRuleJson) {
      setDraft(cloneRule(ruleAcc?.automation?.autoColecao));
      setBaseRuleJson(serverRuleJson);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRuleAccId, serverRuleJson]);

  // Filtros da lista de Pokémon (unificados com Inventários › Pokémon)
  const [localFilter, setLocalFilter] = usePref<LocalFilter>("colecao.filtro", ["todos", "equipe", "depot", "colecao"], "colecao");
  const [search, setSearch] = useState("");
  const [onlyShiny, setOnlyShiny] = useState(false);
  const [sortBy, setSortBy] = usePref<SortKey>(
    "colecao.ordem",
    ["power", "level", "grade", "quality", "potency", "iv", "recent", "name"],
    "grade",
  );
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<PokemonRow | null>(null);
  const [removeErr, setRemoveErr] = useState<string | null>(null);
  const [moveNotice, setMoveNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [limit, setLimit] = useState(80);

  useEffect(() => {
    if (!moveNotice) return;
    const timer = setTimeout(() => setMoveNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [moveNotice]);

  const counts = useMemo(() => {
    const c = { todos: 0, equipe: 0, depot: 0, colecao: 0 };
    for (const p of rows ?? []) {
      c.todos += 1;
      c[localOf(p)] += 1;
    }
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (rows ?? [])
      .filter((p) => {
        if (localFilter !== "todos" && localOf(p) !== localFilter) return false;
        if (onlyShiny && !p.shiny) return false;
        if (q) {
          const hitName = (p.name ?? "").toLowerCase().includes(q);
          const hitType = p.types.some((tp) => tp.toLowerCase().includes(q) || (TYPE_NAME[tp] && t(TYPE_NAME[tp]).toLowerCase().includes(q)));
          if (!hitName && !hitType) return false;
        }
        return true;
      })
      .sort(SORTS[sortBy].fn);
  }, [rows, localFilter, search, onlyShiny, sortBy, t]);

  const activeRulePills = useMemo(() => {
    const pills: string[] = [];
    if (draft.lendario.on) pills.push(t(m.lendCurto));
    if (draft.shiny.on) pills.push("Shiny");
    if (draft.potencial.on) pills.push(t(m.potencialLabel));
    if (draft.pot.on) pills.push(`P${draft.pot.min}+`);
    if (draft.qual.on) pills.push(`Q ≥ ${fmtDec(draft.qual.min, 1)}`);
    if (draft.nota.on) pills.push(t(m.notaGe, { n: fmtDec(draft.nota.min, 1) }));
    if (draft.iv.on) pills.push(t(m.ivCurto));
    return pills;
  }, [draft, t]);

  const saveRule = async (allOnline: boolean) => {
    setSavingRule(allOnline ? "all" : "one");
    setRuleMsg(null);
    try {
      if (allOnline) {
        const targets = ids.filter((i) => accounts[i]?.status === "online");
        if (targets.length === 0) throw new Error(t(m.nenhumaOnline));
        await Promise.all(targets.map((i) => actions.setAutoColecao(i, draft)));
        setRuleMsg({ tone: "ok", text: t(m.salvoTodas, { n: targets.length }) });
      } else {
        if (!effectiveRuleAccId) throw new Error(t(m.selecione));
        await actions.setAutoColecao(effectiveRuleAccId, draft);
        setRuleMsg({ tone: "ok", text: t(m.salvoEm, { nick: ruleAcc?.nick ?? effectiveRuleAccId }) });
      }
      setBaseRuleJson(JSON.stringify(draft));
      setRulesPref("closed");
      setTimeout(() => setRefreshNonce((n) => n + 1), 900);
    } catch (e) {
      setRuleMsg({ tone: "err", text: e instanceof Error ? e.message : t(m.erroSalvar) });
    } finally {
      setSavingRule(false);
    }
  };

  const movePokemon = async (p: PokemonRow, to: "colecao" | "depot") => {
    const key = `${p.account}:${p.id}`;
    if (movingKey) return;
    setMovingKey(key);
    setRemoveErr(null);
    setMoveNotice(null);
    try {
      await actions.moveCollection(p.account, p.id, to);
      setMoveNotice({
        ok: true,
        text: to === "colecao" ? t(m.foiColecao, { nome: p.name }) : t(m.foiDepot, { nome: p.name }),
      });
      if (to === "depot") setPendingRemove(null);
      setRefreshNonce((n) => n + 1);
    } catch (e) {
      const msgText = e instanceof Error ? e.message : t(m.erroMover, { nome: p.name });
      if (to === "depot") setRemoveErr(msgText);
      else setMoveNotice({ ok: false, text: msgText });
    } finally {
      setMovingKey(null);
    }
  };

  const ruleOwnerLabel =
    account === "all"
      ? t(m.regrasBaseTodas, { nick: ruleAcc?.nick ?? "—" })
      : t(m.regrasDe, { nick: ruleAcc?.nick ?? "—" });

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Resumo */}
      <div className="card grid grid-cols-3 divide-x divide-line overflow-hidden">
        {(
          [
            ["colecao", t(m.naColecao), counts.colecao, "text-fg", <BookmarkCheck key="i" className="size-4" aria-hidden />],
            ["depot", t(m.noDepot), counts.depot, "text-fg", <LockOpen key="i" className="size-4" aria-hidden />],
            ["equipe", t(m.naEquipe), counts.equipe, "text-success", <Star key="i" className="size-4" aria-hidden />],
          ] as [LocalFilter, React.ReactNode, number, string, React.ReactNode][]
        ).map(([k, lbl, n, tone, icon]) => (
          <button
            key={k}
            type="button"
            onClick={() => setLocalFilter(k)}
            aria-pressed={localFilter === k}
            className={`relative flex min-w-0 flex-col gap-1.5 px-3 py-3 text-left transition-colors sm:px-5 sm:py-4 ${localFilter === k ? "bg-tile" : "hover:bg-tile/60"}`}
          >
            <span className="flex items-center gap-1.5 text-xs font-medium text-mute sm:text-sm">
              {icon}
              {lbl}
            </span>
            <span className={`tnum font-display text-2xl font-bold leading-none tracking-tight sm:text-[2rem] ${tone}`}>{fmtInt(n)}</span>
            {localFilter === k && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-brand" aria-hidden />}
          </button>
        ))}
      </div>

      {/* Painel de Critérios do Auto-Coleção (ligado ao seletor do topo) */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2">
            <Filter className="mt-1 size-4 shrink-0 text-mute" aria-hidden />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <h2 className="section-title">{t(m.criterios)}</h2>
                <span className="rounded-full bg-tile px-2.5 py-0.5 text-xs font-medium text-fg">
                  {ruleOwnerLabel}
                </span>
                {isDirty && (
                  <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                    {t(m.naoSalvo)}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-mute">{t(m.criteriosDesc)}</p>
              {!rulesOpen && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {activeRulePills.length > 0 ? (
                    activeRulePills.map((pill) => (
                      <span key={pill} className="rounded-full bg-tile px-2 py-0.5 text-xs font-medium text-fg">
                        {pill}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-mute">{t(m.nenhumaRegraAtiva)}</span>
                  )}
                </div>
              )}
              {!rulesOpen && ruleMsg && (
                <p className={`mt-2 text-xs font-medium ${ruleMsg.tone === "ok" ? "text-success" : "text-danger"}`} role="status">
                  {ruleMsg.text}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={rulesOpen}
            onClick={() => setRulesPref(rulesOpen ? "closed" : "open")}
            className="btn shrink-0"
          >
            {rulesOpen ? t(m.ocultar) : t(m.configurar)}
            <ChevronDown className={`size-4 transition-transform duration-200 ${rulesOpen ? "rotate-180" : ""}`} aria-hidden />
          </button>
        </div>

        {rulesOpen && (
          <div className="mt-4 space-y-3 border-t border-line pt-4">
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              <RuleToggle
                label={t(m.lendLabel)}
                hint={t(m.lendHint)}
                on={draft.lendario.on}
                onToggle={() => setDraft((d) => ({ ...d, lendario: { on: !d.lendario.on } }))}
              />

              <RuleToggle
                label="Shiny"
                hint={t(m.shinyHint)}
                on={draft.shiny.on}
                onToggle={() => setDraft((d) => ({ ...d, shiny: { on: !d.shiny.on } }))}
              />

              <RuleToggle
                label={t(m.potencialLabel)}
                hint={t(m.potencialHint)}
                on={draft.potencial.on}
                onToggle={() => setDraft((d) => ({ ...d, potencial: { on: !d.potencial.on } }))}
              />

              <RuleToggle
                label={t(m.potLabel)}
                hint={t(m.potHint)}
                on={draft.pot.on}
                onToggle={() => setDraft((d) => ({ ...d, pot: { ...d.pot, on: !d.pot.on } }))}
              >
                <div className="flex gap-0.5 rounded-full bg-surface p-0.5">
                  {POT_OPTIONS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, pot: { on: true, min: p } }))}
                      className={`flex-1 rounded-full py-1 text-xs font-semibold transition-colors ${
                        draft.pot.on && draft.pot.min === p ? "bg-raised text-fg" : "text-mute hover:text-fg"
                      }`}
                    >
                      P{p}
                    </button>
                  ))}
                </div>
              </RuleToggle>

              <RuleToggle
                label={t(m.qualLabel)}
                hint={t(m.qualHint)}
                on={draft.qual.on}
                onToggle={() => setDraft((d) => ({ ...d, qual: { ...d.qual, on: !d.qual.on } }))}
              >
                <div className="flex gap-0.5 rounded-full bg-surface p-0.5">
                  {QUAL_OPTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, qual: { on: true, min: q } }))}
                      className={`tnum flex-1 rounded-full py-1 text-xs font-semibold transition-colors ${
                        draft.qual.on && Math.abs(draft.qual.min - q) < 0.01 ? "bg-raised text-fg" : "text-mute hover:text-fg"
                      }`}
                    >
                      {fmtDec(q, 1)}
                    </button>
                  ))}
                </div>
              </RuleToggle>

              <RuleToggle
                label={t(m.notaLabel)}
                hint={t(m.notaHint)}
                on={draft.nota.on}
                onToggle={() => setDraft((d) => ({ ...d, nota: { ...d.nota, on: !d.nota.on } }))}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={0.5}
                    value={draft.nota.min}
                    aria-label={t(m.notaLabel)}
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(10, Number(e.target.value) || 0));
                      setDraft((d) => ({ ...d, nota: { on: true, min: v } }));
                    }}
                    className={`field tnum w-24 text-sm font-semibold ${draft.nota.on ? "text-fg" : "text-mute"}`}
                  />
                  <span className={`text-xs ${draft.nota.on ? "font-medium text-fg" : "text-mute"}`}>
                    {t(m.notaGe, { n: fmtDec(draft.nota.min, 1) })}
                  </span>
                </div>
              </RuleToggle>
            </div>

            {/* IV mínimo por atributo */}
            <RuleToggle
              label={t(m.ivLabel)}
              hint={t(m.ivHint)}
              on={draft.iv.on}
              onToggle={() => setDraft((d) => ({ ...d, iv: { ...d.iv, on: !d.iv.on } }))}
            >
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {IV_STATS.map(({ key, label }) => (
                  <label key={key} className="block space-y-1">
                    <span className="text-xs font-medium text-mute">{label}</span>
                    <input
                      type="number"
                      min={1}
                      max={32}
                      value={draft.iv.min[key]}
                      onChange={(e) => {
                        const v = Math.max(1, Math.min(32, Math.floor(Number(e.target.value) || 1)));
                        setDraft((d) => ({
                          ...d,
                          iv: { on: v > 1 ? true : d.iv.on, min: { ...d.iv.min, [key]: v } },
                        }));
                      }}
                      className={`field tnum w-full text-center text-sm font-semibold ${draft.iv.on ? "text-fg" : "text-mute"}`}
                    />
                  </label>
                ))}
              </div>
            </RuleToggle>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="text-xs">
                {ruleMsg ? (
                  <span className={ruleMsg.tone === "ok" ? "font-medium text-success" : "font-medium text-danger"}>
                    {ruleMsg.text}
                  </span>
                ) : ruleAcc && ruleAcc.status !== "online" ? (
                  <span className="text-danger">{t(m.contaOffline, { nick: ruleAcc.nick })}</span>
                ) : (
                  <span className="text-mute">{t(m.editando, { nick: ruleAcc?.nick ?? "—" })}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {isDirty && (
                  <button
                    type="button"
                    disabled={Boolean(savingRule)}
                    onClick={() => {
                      setDraft(cloneRule(ruleAcc?.automation?.autoColecao));
                      setBaseRuleJson(serverRuleJson);
                      setRuleMsg(null);
                    }}
                    className="btn"
                  >
                    {t(m.descartar)}
                  </button>
                )}
                <button
                  type="button"
                  disabled={Boolean(savingRule) || !ruleAcc || ruleAcc.status !== "online"}
                  onClick={() => void saveRule(false)}
                  data-active="true"
                  className="btn"
                >
                  {savingRule === "one" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                  {t(m.salvarEm, { nick: ruleAcc?.nick ?? t(m.conta) })}
                </button>
                {ids.length > 1 && (
                  <button
                    type="button"
                    disabled={Boolean(savingRule)}
                    onClick={() => void saveRule(true)}
                    className="btn"
                  >
                    {savingRule === "all" && <Loader2 className="size-3.5 animate-spin" />}
                    {t(m.aplicarTodas)}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Filtros e Lista de Pokémon */}
      <section className="card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            id="col-filter"
            label={t(m.filtrarLocal)}
            rule={false}
            value={localFilter}
            onChange={(k) => {
              setLocalFilter(k);
              setLimit(80);
            }}
            options={(
              [
                ["todos", t(m.tabTodos, { n: fmtInt(counts.todos) })],
                ["equipe", t(m.tabEquipe, { n: fmtInt(counts.equipe) })],
                ["depot", t(m.tabDepot, { n: fmtInt(counts.depot) })],
                ["colecao", t(m.tabColecao, { n: fmtInt(counts.colecao) })],
              ] as [LocalFilter, string][]
            ).map(([id, label]) => ({ id, label }))}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-mute" aria-hidden />
              <input
                type="search"
                aria-label={t(m.buscarPokemon)}
                placeholder={t(m.nomeOuTipo)}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="field w-40 pl-8 sm:w-48"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyShiny((v) => !v)}
              data-active={onlyShiny}
              aria-pressed={onlyShiny}
              className="btn"
            >
              <Sparkles className="size-3.5" aria-hidden />
              Shiny
            </button>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="field w-auto"
              aria-label={t(m.ordenarPor)}
            >
              {Object.entries(SORTS).map(([k, v]) => (
                <option key={k} value={k}>
                  {t(v.label)}
                </option>
              ))}
            </select>
            <SelosLegendButton />
          </div>
        </div>

        {moveNotice && (
          <p
            role={moveNotice.ok ? "status" : "alert"}
            className={`text-sm font-medium ${moveNotice.ok ? "text-success" : "text-danger"}`}
          >
            {moveNotice.text}
          </p>
        )}

        {error && <p className="text-xs font-medium text-danger">{t(m.erroCarregar, { e: error })}</p>}

        {rows === null ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-mute">
            <Loader2 className="size-4 animate-spin" /> {t(m.carregando)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-mute">
            {localFilter === "colecao" ? t(m.nenhumColecao) : t(m.nenhum)}
          </p>
        ) : (
          <>
            <div className="tnum text-sm text-mute">
              {t(m.deTotal, { a: fmtInt(filtered.length), b: fmtInt(rows.length) })}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.slice(0, limit).map((p) => {
                const loc = localOf(p);
                const accObj = accounts[p.account];
                const isOnline = accObj?.status === "online";
                const mKey = `${p.account}:${p.id}`;
                const statusLabel = p.active
                  ? t(m.ativoBadge)
                  : loc === "equipe"
                    ? t(m.equipe)
                    : loc === "colecao"
                      ? t(m.colecao)
                      : t(m.depot);
                return (
                  <div
                    key={mKey}
                    className="tile flex items-center gap-2.5 p-2.5 transition-colors hover:bg-raised"
                  >
                    <button
                      type="button"
                      aria-label={t(m.abrirFicha, { nome: p.name })}
                      {...sheetTrigger((el) => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }, el))}
                      className="grid size-12 shrink-0 place-items-center rounded-well bg-void/50"
                    >
                      <PokemonSprite looktype={p.looktype} species={p.speciesId} size={42} shiny={p.shiny} />
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        {...sheetTrigger((el) => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }, el))}
                        className="block w-full text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-fg">{p.name}</span>
                          {p.shiny && <ShinyMark />}
                          <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${WHERE_TONE[loc]}`}>
                            {statusLabel}
                          </span>
                        </div>
                        <div className="tnum mt-0.5 text-xs text-mute">
                          {t(m.nv, { n: fmtInt(p.level) })}
                          {account === "all" && accObj ? ` · ${accObj.nick}` : ""}
                        </div>
                      </button>
                      <PokemonSelos pk={p} compact interactive className="mt-1" />
                    </div>

                    {loc !== "equipe" && (
                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <button
                          type="button"
                          disabled={!isOnline || movingKey !== null}
                          onClick={() => {
                            if (p.inCollection) {
                              setRemoveErr(null);
                              setPendingRemove(p);
                            } else {
                              void movePokemon(p, "colecao");
                            }
                          }}
                          className={`btn !px-2.5 !py-1 text-xs ${
                            p.inCollection
                              ? "border-danger/35 text-danger hover:border-danger hover:bg-danger/10"
                              : "border-info/35 text-info hover:border-info hover:bg-info/10"
                          }`}
                        >
                          {movingKey === mKey ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden />
                          ) : p.inCollection ? (
                            <ArchiveRestore className="size-3.5" aria-hidden />
                          ) : (
                            <Lock className="size-3.5" aria-hidden />
                          )}
                          <span>{p.inCollection ? t(m.moverDepot) : t(m.moverColecao)}</span>
                        </button>
                        {!isOnline && <span className="text-[10px] text-mute">{t(m.contaOff)}</span>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {filtered.length > limit && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => setLimit((l) => l + 80)}
                  className="btn"
                >
                  {t(m.mostrarMais, { n: fmtInt(filtered.length - limit) })}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <ConfirmDialog
        open={!!pendingRemove}
        title={pendingRemove ? t(m.confirmDepotTitulo, { nome: pendingRemove.name }) : ""}
        confirmLabel={t(m.moverDepot)}
        busy={movingKey !== null}
        danger
        onCancel={() => {
          if (movingKey === null) {
            setPendingRemove(null);
            setRemoveErr(null);
          }
        }}
        onConfirm={() => {
          if (pendingRemove) void movePokemon(pendingRemove, "depot");
        }}
        message={
          <>
            {pendingRemove && t(m.confirmDepotMsg, { nome: pendingRemove.name })}
            {removeErr && <div className="mt-2 font-medium text-danger">{removeErr}</div>}
          </>
        }
      />

      <ConfirmDialog
        open={pendingSwitchAccId !== null}
        title={t(m.trocarContaTitulo)}
        confirmLabel={t(m.descartarCarregar)}
        cancelLabel={t(m.manterRascunho)}
        danger
        onCancel={() => {
          if (!pendingSwitchAccId) return;
          const targetAcc = accounts[pendingSwitchAccId];
          setEditingAccId(pendingSwitchAccId);
          setBaseRuleJson(ruleKey(targetAcc?.automation?.autoColecao));
          setPendingSwitchAccId(null);
          setRuleMsg(null);
        }}
        onConfirm={() => {
          if (!pendingSwitchAccId) return;
          const targetAcc = accounts[pendingSwitchAccId];
          const nextJson = ruleKey(targetAcc?.automation?.autoColecao);
          setEditingAccId(pendingSwitchAccId);
          setDraft(cloneRule(targetAcc?.automation?.autoColecao));
          setBaseRuleJson(nextJson);
          setPendingSwitchAccId(null);
          setRuleMsg(null);
        }}
        message={t(m.trocarContaMsg, {
          antiga: accounts[editingAccId]?.nick ?? editingAccId,
          nova: (pendingSwitchAccId && accounts[pendingSwitchAccId]?.nick) || pendingSwitchAccId || "—",
        })}
      />
    </div>
  );
}
