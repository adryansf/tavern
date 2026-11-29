import { BookmarkCheck, Check, Filter, Loader2, Lock, LockOpen, Search, Sparkles, Star } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PokemonSprite, ShinyMark } from "@/components/Sprites";
import { actions } from "@/lib/actions";
import { usePokemons } from "@/lib/api";
import { accountNumber, useSheet } from "@/lib/sheet";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import type { AutoColecaoRule, PokemonRow } from "@/lib/types";
import { fmtInt, fmtShort } from "@/lib/utils";
import { Tabs } from "@/components/market/shared";
import { usePref } from "@/lib/prefs";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  ativo: { pt: "Ativo", en: "On", es: "Activo" },
  desligado: { pt: "Desligado", en: "Off", es: "Desactivado" },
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
    pt: "Pokémons capturados que atenderem a qualquer critério ativo vão direto para a Coleção (protegidos de venda).",
    en: "Caught Pokémon that meet any active criterion go straight to the Collection (protected from selling).",
    es: "Los Pokémon capturados que cumplan cualquier criterio activo van directo a la Colección (protegidos de venta).",
  },
  contaConfig: { pt: "Conta para configurar Auto-Coleção", en: "Account to configure Auto-Collection", es: "Cuenta para configurar la Auto-Colección" },
  ocultar: { pt: "Ocultar", en: "Hide", es: "Ocultar" },
  configurar: { pt: "Configurar", en: "Configure", es: "Configurar" },
  lendLabel: { pt: "Lendário / Mítico", en: "Legendary / Mythical", es: "Legendario / Mítico" },
  lendHint: { pt: "Guarda automaticamente lendários e míticos", en: "Automatically keeps legendaries and mythicals", es: "Guarda automáticamente legendarios y míticos" },
  shinyHint: { pt: "Guarda automaticamente qualquer Pokémon Shiny", en: "Automatically keeps any shiny Pokémon", es: "Guarda automáticamente cualquier Pokémon shiny" },
  potencialLabel: { pt: "Potencial", en: "Potential", es: "Potencial" },
  potencialHint: { pt: "Guarda Pokémons marcados com potencial alto", en: "Keeps Pokémon marked with high potential", es: "Guarda Pokémon marcados con potencial alto" },
  potLabel: { pt: "Potência mínima", en: "Minimum potency", es: "Potencia mínima" },
  potHint: { pt: "Guarda se potência ≥ escolhida", en: "Keeps if potency ≥ selected", es: "Guarda si la potencia ≥ elegida" },
  qualLabel: { pt: "Qualidade mínima", en: "Minimum quality", es: "Calidad mínima" },
  qualHint: { pt: "Guarda se qualidade ≥ escolhida", en: "Keeps if quality ≥ selected", es: "Guarda si la calidad ≥ elegida" },
  notaLabel: { pt: "Nota mínima", en: "Minimum score", es: "Nota mínima" },
  notaHint: { pt: "Guarda se nota geral ≥ valor (0 a 10)", en: "Keeps if overall score ≥ value (0 to 10)", es: "Guarda si la nota general ≥ valor (0 a 10)" },
  notaGe: { pt: "Nota ≥ {n}", en: "Score ≥ {n}", es: "Nota ≥ {n}" },
  ivLabel: { pt: "IV mínimo por atributo", en: "Minimum IV per stat", es: "IV mínimo por atributo" },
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
  tabColecao: { pt: "Coleção ({n})", en: "Collection ({n})", es: "Colección ({n})" },
  tabDepot: { pt: "Depot ({n})", en: "Depot ({n})", es: "Depot ({n})" },
  tabEquipe: { pt: "Equipe ({n})", en: "Team ({n})", es: "Equipo ({n})" },
  tabTodos: { pt: "Todos ({n})", en: "All ({n})", es: "Todos ({n})" },
  buscar: { pt: "Buscar Pokémon…", en: "Search Pokémon…", es: "Buscar Pokémon…" },
  ordenarPor: { pt: "Ordenar por", en: "Sort by", es: "Ordenar por" },
  ordNota: { pt: "Ordenar: Nota", en: "Sort: Score", es: "Ordenar: Nota" },
  ordQualidade: { pt: "Ordenar: Qualidade", en: "Sort: Quality", es: "Ordenar: Calidad" },
  ordPotencia: { pt: "Ordenar: Potência", en: "Sort: Potency", es: "Ordenar: Potencia" },
  ordNivel: { pt: "Ordenar: Nível", en: "Sort: Level", es: "Ordenar: Nivel" },
  ordIv: { pt: "Ordenar: IV Total", en: "Sort: IV total", es: "Ordenar: IV total" },
  ordRecentes: { pt: "Ordenar: Mais recentes", en: "Sort: Most recent", es: "Ordenar: Más recientes" },
  erroCarregar: { pt: "Erro ao carregar Pokémons: {e}", en: "Error loading Pokémon: {e}", es: "Error al cargar Pokémon: {e}" },
  carregando: { pt: "Carregando Pokémons…", en: "Loading Pokémon…", es: "Cargando Pokémon…" },
  nenhumColecao: {
    pt: "Nenhum Pokémon encontrado na Coleção com estes filtros.",
    en: "No Pokémon found in the Collection with these filters.",
    es: "Ningún Pokémon encontrado en la Colección con estos filtros.",
  },
  nenhum: { pt: "Nenhum Pokémon encontrado.", en: "No Pokémon found.", es: "Ningún Pokémon encontrado." },
  cliqueFicha: { pt: "Clique para abrir a ficha completa", en: "Click to open the full details", es: "Haz clic para abrir la ficha completa" },
  nv: { pt: "Nv.{n}", en: "Lv.{n}", es: "Nv.{n}" },
  nota: { pt: "Nota {n}", en: "Score {n}", es: "Nota {n}" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  contaOff: { pt: "Conta offline", en: "Account offline", es: "Cuenta offline" },
  removerColecao: {
    pt: "Remover da Coleção (mover para o Depot)",
    en: "Remove from Collection (move to Depot)",
    es: "Quitar de la Colección (mover al Depot)",
  },
  moverColecao: {
    pt: "Mover para a Coleção (protege contra venda)",
    en: "Move to Collection (protects from selling)",
    es: "Mover a la Colección (protege contra venta)",
  },
  colecao: { pt: "Coleção", en: "Collection", es: "Colección" },
  guardar: { pt: "Guardar", en: "Keep", es: "Guardar" },
  mostrarMais: { pt: "Mostrar mais ({n} restantes)", en: "Show more ({n} left)", es: "Mostrar más ({n} restantes)" },
});

type LocalFilter = "colecao" | "depot" | "equipe" | "todos";
type SortKey = "grade" | "quality" | "potency" | "level" | "ivTotal" | "recent";

const IV_STATS: { key: "hp" | "atk" | "def" | "spAtk" | "spDef" | "speed"; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "atk", label: "Atk" },
  { key: "def", label: "Def" },
  { key: "spAtk", label: "SpA" },
  { key: "spDef", label: "SpD" },
  { key: "speed", label: "Spe" },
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

function localOf(p: PokemonRow): "equipe" | "colecao" | "depot" {
  if (p.slot != null) return "equipe";
  return p.inCollection ? "colecao" : "depot";
}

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
          <div className={`text-sm font-semibold ${on ? "text-fg" : "text-fg/80"}`}>{label}</div>
          {hint && <div className="mt-0.5 text-xs text-mute">{hint}</div>}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={onToggle}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
            on ? "bg-success/10 text-success" : "bg-surface text-mute hover:text-fg"
          }`}
        >
          <span className={`size-2 rounded-full ${on ? "bg-success" : "bg-mute/50"}`} />
          {on ? t(m.ativo) : t(m.desligado)}
        </button>
      </div>
      {children && <div className="mt-2.5">{children}</div>}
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

  // Conta alvo para editar as regras do Auto-Coleção (se estiver em "all", usa a 1ª online ou 1ª da lista).
  const [ruleAccId, setRuleAccId] = useState<string>("");
  const effectiveRuleAccId = useMemo(() => {
    if (account !== "all" && accounts[account]) return account;
    if (ruleAccId && accounts[ruleAccId]) return ruleAccId;
    return ids.find((i) => accounts[i]?.status === "online") ?? ids[0] ?? "";
  }, [account, ruleAccId, accounts, ids]);

  const ruleAcc = effectiveRuleAccId ? accounts[effectiveRuleAccId] : undefined;
  const serverRuleJson = JSON.stringify(ruleAcc?.automation?.autoColecao ?? null);

  const [draft, setDraft] = useState<AutoColecaoRule>(() => cloneRule(ruleAcc?.automation?.autoColecao));
  const [savingRule, setSavingRule] = useState<false | "one" | "all">(false);
  const [ruleMsg, setRuleMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [rulesOpen, setRulesOpen] = useState(true);

  useEffect(() => {
    setDraft(cloneRule(ruleAcc?.automation?.autoColecao));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveRuleAccId, serverRuleJson]);

  // Filtros da lista de Pokémons
  const [localFilter, setLocalFilter] = usePref<LocalFilter>("colecao.filtro", ["colecao", "depot", "equipe", "todos"], "colecao");
  const [search, setSearch] = useState("");
  const [onlyShiny, setOnlyShiny] = useState(false);
  const [sortBy, setSortBy] = usePref<SortKey>("colecao.ordem", ["grade", "quality", "potency", "level", "ivTotal", "recent"], "grade");
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [limit, setLimit] = useState(80);

  const counts = useMemo(() => {
    const c = { colecao: 0, depot: 0, equipe: 0, todos: 0 };
    for (const p of rows ?? []) {
      c.todos += 1;
      c[localOf(p)] += 1;
    }
    return c;
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (rows ?? []).filter((p) => {
      if (localFilter !== "todos" && localOf(p) !== localFilter) return false;
      if (onlyShiny && !p.shiny) return false;
      if (q && !(p.name ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
    list.sort((a, b) => {
      switch (sortBy) {
        case "quality":
          return (b.quality ?? 0) - (a.quality ?? 0) || (b.grade ?? 0) - (a.grade ?? 0);
        case "potency":
          return (b.potency ?? 0) - (a.potency ?? 0) || (b.grade ?? 0) - (a.grade ?? 0);
        case "level":
          return (b.level ?? 0) - (a.level ?? 0) || (b.grade ?? 0) - (a.grade ?? 0);
        case "ivTotal":
          return (b.ivTotal ?? 0) - (a.ivTotal ?? 0) || (b.grade ?? 0) - (a.grade ?? 0);
        case "recent":
          return (b.caughtAt ?? 0) - (a.caughtAt ?? 0);
        default:
          return (b.grade ?? 0) - (a.grade ?? 0) || (b.quality ?? 0) - (a.quality ?? 0);
      }
    });
    return list;
  }, [rows, localFilter, search, onlyShiny, sortBy]);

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
      setTimeout(() => setRefreshNonce((n) => n + 1), 900);
    } catch (e) {
      setRuleMsg({ tone: "err", text: e instanceof Error ? e.message : t(m.erroSalvar) });
    } finally {
      setSavingRule(false);
    }
  };

  const toggleCollection = async (p: PokemonRow) => {
    const key = `${p.account}:${p.id}`;
    if (movingKey) return;
    const to = p.inCollection ? "depot" : "colecao";
    setMovingKey(key);
    try {
      await actions.moveCollection(p.account, p.id, to);
      setRefreshNonce((n) => n + 1);
    } catch {
      /* erro tratado no próximo refresh */
    } finally {
      setMovingKey(null);
    }
  };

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

      {/* Painel de Critérios do Auto-Coleção */}
      <section className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2">
            <Filter className="mt-1 size-4 shrink-0 text-mute" aria-hidden />
            <div>
              <h2 className="section-title">{t(m.criterios)}</h2>
              <p className="mt-0.5 text-xs text-mute">{t(m.criteriosDesc)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {account === "all" && ids.length > 0 && (
              <select
                className="field text-xs sm:text-sm"
                value={effectiveRuleAccId}
                onChange={(e) => setRuleAccId(e.target.value)}
                aria-label={t(m.contaConfig)}
              >
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {accounts[id]?.nick ?? id} {accounts[id]?.status === "online" ? "" : "(offline)"}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setRulesOpen((v) => !v)}
              className="btn"
            >
              {rulesOpen ? t(m.ocultar) : t(m.configurar)}
            </button>
          </div>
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
                        draft.pot.min === p ? "bg-raised text-fg" : "text-mute hover:text-fg"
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
                        Math.abs(draft.qual.min - q) < 0.01 ? "bg-raised text-fg" : "text-mute hover:text-fg"
                      }`}
                    >
                      {q.toFixed(1)}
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
                    onChange={(e) => {
                      const v = Math.max(0, Math.min(10, Number(e.target.value) || 0));
                      setDraft((d) => ({ ...d, nota: { ...d.nota, min: v } }));
                    }}
                    className="field tnum w-24 text-sm font-semibold"
                  />
                  <span className="text-xs text-mute">{t(m.notaGe, { n: draft.nota.min.toFixed(1) })}</span>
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
                      className="field tnum w-full text-center text-sm font-semibold"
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

      {/* Filtros e Lista de Pokémons */}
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
                ["colecao", t(m.tabColecao, { n: counts.colecao })],
                ["depot", t(m.tabDepot, { n: counts.depot })],
                ["equipe", t(m.tabEquipe, { n: counts.equipe })],
                ["todos", t(m.tabTodos, { n: counts.todos })],
              ] as [LocalFilter, string][]
            ).map(([id, label]) => ({ id, label }))}
          />

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-mute" />
              <input
                type="search"
                placeholder={t(m.buscar)}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="field w-40 pl-8 sm:w-48"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyShiny((v) => !v)}
              data-active={onlyShiny}
              className="btn"
            >
              <Sparkles className="size-3.5" aria-hidden />
              Shiny
            </button>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="field"
              aria-label={t(m.ordenarPor)}
            >
              <option value="grade">{t(m.ordNota)}</option>
              <option value="quality">{t(m.ordQualidade)}</option>
              <option value="potency">{t(m.ordPotencia)}</option>
              <option value="level">{t(m.ordNivel)}</option>
              <option value="ivTotal">{t(m.ordIv)}</option>
              <option value="recent">{t(m.ordRecentes)}</option>
            </select>
          </div>
        </div>

        {error && <p className="text-xs font-medium text-danger">{t(m.erroCarregar, { e: error })}</p>}

        {rows === null ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-mute">
            <Loader2 className="size-4 animate-spin" /> {t(m.carregando)}
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-10 text-center text-sm text-mute">
            {localFilter === "colecao"
              ? t(m.nenhumColecao)
              : t(m.nenhum)}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.slice(0, limit).map((p) => {
                const loc = localOf(p);
                const accObj = accounts[p.account];
                const isOnline = accObj?.status === "online";
                const mKey = `${p.account}:${p.id}`;
                return (
                  <div
                    key={mKey}
                    className="tile flex items-center gap-2.5 p-2.5 transition-colors hover:bg-raised"
                  >
                    <button
                      type="button"
                      onClick={(e) => openSheet({ kind: "own", account: accountNumber(p.account), id: p.id }, e.currentTarget)}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      title={t(m.cliqueFicha)}
                    >
                      <div className="flex size-11 shrink-0 items-center justify-center">
                        <PokemonSprite looktype={p.looktype} species={p.speciesId} size={40} shiny={p.shiny} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-sm font-semibold text-fg">{p.name}</span>
                          {p.shiny && <ShinyMark />}
                          {account === "all" && accObj && (
                            <span className="ml-auto shrink-0 rounded-full bg-surface px-2 py-0.5 text-xs font-medium text-mute">
                              {accObj.nick}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
                          <span className="tnum font-medium text-fg">{t(m.nv, { n: fmtShort(p.level) })}</span>
                          {p.grade != null && <span className="tnum text-fg">{t(m.nota, { n: p.grade.toFixed(1) })}</span>}
                          {p.quality != null && <span className="tnum">Q {p.quality.toFixed(2)}</span>}
                          {p.potency != null && <span className="tnum">P{p.potency}</span>}
                          <span className="tnum">IV {p.ivTotal}</span>
                        </div>
                      </div>
                    </button>

                    {loc === "equipe" ? (
                      <span className="shrink-0 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
                        {t(m.equipe)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline || movingKey === mKey}
                        onClick={() => void toggleCollection(p)}
                        title={
                          !isOnline
                            ? t(m.contaOff)
                            : p.inCollection
                              ? t(m.removerColecao)
                              : t(m.moverColecao)
                        }
                        className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                          p.inCollection
                            ? "bg-brand/10 text-brand hover:bg-danger/10 hover:text-danger"
                            : "bg-surface text-mute hover:text-fg"
                        }`}
                      >
                        {movingKey === mKey ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : p.inCollection ? (
                          <Lock className="size-3.5" />
                        ) : (
                          <LockOpen className="size-3.5" />
                        )}
                        <span>{p.inCollection ? t(m.colecao) : t(m.guardar)}</span>
                      </button>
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
    </div>
  );
}
