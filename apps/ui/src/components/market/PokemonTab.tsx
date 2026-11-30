import { AnimatePresence } from "framer-motion";
import { Bell, RotateCcw, Scale, ShoppingCart, SlidersHorizontal, Tags, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PokemonSelos } from "@/components/PokemonSelos";
import { PokemonSprite, ShinyMark, lookOf } from "@/components/Sprites";
import { useEscape } from "@/lib/escape";
import { type Criterio, type Listing, type Moeda, RANGE_KEYS, type RangeKey, type VitrineQuery, marketApi, secondsUntil } from "@/lib/market";
import { useScrollLock } from "@/lib/scrollLock";
import { TYPES, TYPE_COLOR } from "@/lib/typeChart";
import { fmtInt } from "@/lib/utils";
import { sheetTrigger, useSheet } from "@/lib/sheet";
import { BuyDialog } from "./BuyDialog";
import { RuleDialog } from "./RulesTab";
import { useMarketNav } from "./nav";
import { AbbrTip, Chip, CurrencyToggle, ErrorBox, FilterBlock, Loading, Money, type MoedaSel, Pager, RangeField, TYPE_PT, fmtCountdown, fmtDec, parseNum, useAsync, useTick } from "./shared";
import { usePref } from "@/lib/prefs";
import { type StrMsg, msgs, useT } from "@/lib/i18n";

const same = (s: string): StrMsg => ({ pt: s, en: s, es: s });

const m = msgs({
  busca: { pt: "Busca", en: "Search", es: "Búsqueda" },
  nomePh: { pt: "Nome do Pokémon…", en: "Pokémon name…", es: "Nombre del Pokémon…" },
  nome: { pt: "Nome do Pokémon", en: "Pokémon name", es: "Nombre del Pokémon" },
  ordem: { pt: "Ordem", en: "Sort", es: "Orden" },
  desempate: { pt: "Desempate na ordem em que você marcou.", en: "Tiebreak in the order you checked them.", es: "Desempate en el orden en que los marcaste." },
  marque: { pt: "Marque critérios para priorizar (até 6).", en: "Check criteria to prioritize (up to 6).", es: "Marca criterios para priorizar (hasta 6)." },
  marcacoes: { pt: "Marcações", en: "Tags", es: "Marcas" },
  tipos: { pt: "Tipos{n}", en: "Types{n}", es: "Tipos{n}" },
  tiposTitle: { pt: "Todos os tipos marcados ou qualquer um deles", en: "All checked types or any of them", es: "Todos los tipos marcados o cualquiera de ellos" },
  todosJuntos: { pt: "todos juntos", en: "all together", es: "todos juntos" },
  qualquerUm: { pt: "qualquer um", en: "any of them", es: "cualquiera" },
  soTodos: { pt: "Só Pokémon que têm todos os tipos marcados.", en: "Only Pokémon that have all the checked types.", es: "Solo Pokémon que tienen todos los tipos marcados." },
  deQualquer: { pt: "Pokémon de qualquer um dos tipos marcados.", en: "Pokémon of any of the checked types.", es: "Pokémon de cualquiera de los tipos marcados." },
  faixas: { pt: "Faixas", en: "Ranges", es: "Rangos" },
  nivel: { pt: "Nível", en: "Level", es: "Nivel" },
  potencia: { pt: "Potência", en: "Potency", es: "Potencia" },
  qualidade: { pt: "Qualidade", en: "Quality", es: "Calidad" },
  nota: { pt: "Nota", en: "Score", es: "Nota" },
  preco: { pt: "Preço", en: "Price", es: "Precio" },
  ivsStat: { pt: "IVs por stat {n}", en: "IVs per stat {n}", es: "IVs por stat {n}" },
  umA32: { pt: "1 a 32", en: "1 to 32", es: "1 a 32" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  avisarTitle: {
    pt: "Cria um alerta com a busca, o 1º tipo, shiny, P5 e nível mínimo",
    en: "Creates an alert with the search, the 1st type, shiny, P5 and minimum level",
    es: "Crea una alerta con la búsqueda, el 1.er tipo, shiny, P5 y nivel mínimo",
  },
  avisar: { pt: "Avisar", en: "Alert me", es: "Avisarme" },
  filtros: { pt: "Filtros", en: "Filters", es: "Filtros" },
  anuncios: { pt: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> anúncios</>, en: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> listings</>, es: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> anuncios</> },
  consultando: { pt: "Consultando…", en: "Checking…", es: "Consultando…" },
  tirarFiltro: { pt: "Tirar o filtro {v}", en: "Remove filter {v}", es: "Quitar el filtro {v}" },
  consultandoVitrine: { pt: "Consultando a vitrine…", en: "Checking the showcase…", es: "Consultando el escaparate…" },
  nenhum: { pt: "Nenhum Pokémon com esses filtros.", en: "No Pokémon match these filters.", es: "Ningún Pokémon con esos filtros." },
  colPokemon: { pt: "Pokémon", en: "Pokémon", es: "Pokémon" },
  colQual: { pt: "Qual.", en: "Qual.", es: "Cal." },
  pTip: { pt: "Potência (P1 a P5): bônus percentual em todos os stats.", en: "Potency (P1 to P5): percentage bonus on all stats.", es: "Potencia (P1 a P5): bonificación porcentual en todos los stats." },
  qualTip: { pt: "Qualidade (0,8 a 1,8): multiplicador dos stats do Pokémon.", en: "Quality (0.8 to 1.8): multiplier for the Pokémon's stats.", es: "Calidad (0,8 a 1,8): multiplicador de los stats del Pokémon." },
  legendaSelos: {
    pt: "P = Potência · IV = Valores Individuais (6–192) · Q / Qual. = Qualidade · N = Nota (0–10)",
    en: "P = Potency · IV = Individual Values (6–192) · Q / Qual. = Quality · N = Score (0–10)",
    es: "P = Potencia · IV = Valores Individuales (6–192) · Q / Cal. = Calidad · N = Nota (0–10)",
  },
  abrirFicha: { pt: "Abrir a ficha de {v}", en: "Open {v}'s sheet", es: "Abrir la ficha de {v}" },
  nv: { pt: "nv. {n}", en: "lv. {n}", es: "nv. {n}" },
  liberaEm: { pt: "libera em {t}", en: "unlocks in {t}", es: "se libera en {t}" },
  valeTitle: { pt: "Vale a pena trocar o meu Pokémon por este?", en: "Worth swapping my Pokémon for this one?", es: "¿Vale la pena cambiar mi Pokémon por este?" },
  valeAria: { pt: "Vale a pena comprar {v}?", en: "Worth buying {v}?", es: "¿Vale la pena comprar {v}?" },
  precTitle: { pt: "Precificar: quanto este Pokémon costuma valer", en: "Pricing: what this Pokémon is usually worth", es: "Tasar: cuánto suele valer este Pokémon" },
  precAria: { pt: "Precificar {v}", en: "Price {v}", es: "Tasar {v}" },
  comprarNm: { pt: "Comprar {v}", en: "Buy {v}", es: "Comprar {v}" },
  comprar: { pt: "Comprar", en: "Buy", es: "Comprar" },
  filtrosVitrine: { pt: "Filtros da vitrine", en: "Showcase filters", es: "Filtros del escaparate" },
  fechar: { pt: "Fechar", en: "Close", es: "Cerrar" },
});

const ORDERS = [
  { id: "baratos", label: { pt: "Mais baratos", en: "Cheapest", es: "Más baratos" } as StrMsg },
  { id: "recentes", label: { pt: "Mais recentes", en: "Newest", es: "Más recientes" } as StrMsg },
  { id: "caros", label: { pt: "Mais caros", en: "Priciest", es: "Más caros" } as StrMsg },
];
const CRITERIOS: { id: Criterio; label: StrMsg }[] = [
  { id: "nota", label: m.nota }, { id: "iv", label: same("IV") }, { id: "qualidade", label: m.qualidade }, { id: "potencia", label: m.potencia },
  { id: "nivel", label: m.nivel }, { id: "refino", label: { pt: "Refino", en: "Refinement", es: "Refinamiento" } }, { id: "ivHp", label: same("IV HP") }, { id: "ivAtk", label: same("IV Atk") },
  { id: "ivDef", label: same("IV Def") }, { id: "ivSpAtk", label: same("IV Sp.Atk") }, { id: "ivSpDef", label: same("IV Sp.Def") }, { id: "ivSpd", label: same("IV Speed") },
];
const FLAGS = [
  { id: "soShiny", label: same("✨ Shiny") },
  { id: "soP5", label: same("P5") },
  { id: "soMega", label: same("Mega") },
  { id: "soLendario", label: { pt: "Lendário", en: "Legendary", es: "Legendario" } as StrMsg, title: { pt: "Lendários e míticos", en: "Legendaries and mythicals", es: "Legendarios y míticos" } as StrMsg },
  { id: "soTmElemental", label: { pt: "TM elemental", en: "Elemental TM", es: "MT elemental" } as StrMsg },
  { id: "soTmAoe", label: { pt: "TM AoE", en: "AoE TM", es: "MT AoE" } as StrMsg },
  { id: "semOutland", label: { pt: "Sem Outland", en: "No Outland", es: "Sin Outland" } as StrMsg, title: { pt: "Esconde as espécies de Outland (#2001+)", en: "Hides Outland species (#2001+)", es: "Oculta las especies de Outland (#2001+)" } as StrMsg },
] as const;
type Flag = (typeof FLAGS)[number]["id"];
const IVS: { id: string; label: string; keys: [RangeKey, RangeKey] }[] = [
  { id: "hp", label: "HP", keys: ["ivHpMin", "ivHpMax"] }, { id: "atk", label: "Atk", keys: ["ivAtkMin", "ivAtkMax"] },
  { id: "def", label: "Def", keys: ["ivDefMin", "ivDefMax"] }, { id: "spAtk", label: "Sp.Atk", keys: ["ivSpAtkMin", "ivSpAtkMax"] },
  { id: "spDef", label: "Sp.Def", keys: ["ivSpDefMin", "ivSpDefMax"] }, { id: "speed", label: "Speed", keys: ["ivSpdMin", "ivSpdMax"] },
];
const DECIMAL = new Set<RangeKey>(["qualidadeMin", "qualidadeMax", "notaMin", "notaMax"]);

interface Filters {
  busca: string;
  ordem: string;
  elementos: string[];
  tiposUnidos: boolean;
  criterios: Criterio[];
  flags: Partial<Record<Flag, boolean>>;
  ranges: Partial<Record<RangeKey, string>>;
}
const EMPTY: Filters = { busca: "", ordem: "baratos", elementos: [], tiposUnidos: true, criterios: [], flags: {}, ranges: {} };
const STORE_KEY = "mercado.pokemon.filtros.v2";
function loadFilters(): Filters {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<Filters>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

const activeCount = (f: Filters) =>
  f.elementos.length + f.criterios.length + Object.values(f.flags).filter(Boolean).length + Object.values(f.ranges).filter((v) => v && v.trim()).length + (f.ordem !== "baratos" ? 1 : 0);

function toQuery(f: Filters, moeda: Moeda, pagina: number): VitrineQuery {
  const q: VitrineQuery = { moeda, ordem: f.ordem, busca: f.busca.trim(), pagina, elementos: f.elementos, tiposUnidos: f.tiposUnidos, criterios: f.criterios, ...f.flags };
  for (const k of RANGE_KEYS) {
    const v = f.ranges[k];
    if (v) q[k] = parseNum(v, DECIMAL.has(k));
  }
  return q;
}

/** Painel de filtros (lateral no computador, gaveta no celular). Tudo vai para o jogo, que filtra a vitrine inteira. */
function FilterPanel({ f, set, moeda, setMoeda, onReset, onAlert }: { f: Filters; set: (p: Partial<Filters>) => void; moeda: MoedaSel; setMoeda: (m: MoedaSel) => void; onReset: () => void; onAlert: () => void }) {
  const r = (k: RangeKey) => f.ranges[k] ?? "";
  const setR = (k: RangeKey) => (v: string) => set({ ranges: { ...f.ranges, [k]: v } });
  const toggleType = (t: string) => set({ elementos: f.elementos.includes(t) ? f.elementos.filter((x) => x !== t) : [...f.elementos, t] });
  const toggleCrit = (c: Criterio) => set({ criterios: f.criterios.includes(c) ? f.criterios.filter((x) => x !== c) : f.criterios.length >= 6 ? f.criterios : [...f.criterios, c] });
  const ivOn = IVS.filter((s) => r(s.keys[0]) || r(s.keys[1])).length;
  const tt = useT();
  return (
    <div className="card overflow-hidden">
      <FilterBlock title={tt(m.busca)}>
        <input className="field w-full" type="search" placeholder={tt(m.nomePh)} value={f.busca} onChange={(e) => set({ busca: e.target.value })} aria-label={tt(m.nome)} maxLength={40} />
        <CurrencyToggle value={moeda} onChange={setMoeda} allowAll className="w-full [&>button]:!flex-1 [&>button]:!px-2" />
      </FilterBlock>

      <FilterBlock title={tt(m.ordem)} hint={f.criterios.length ? tt(m.desempate) : tt(m.marque)}>
        <select className="field w-full" value={f.ordem} onChange={(e) => set({ ordem: e.target.value })} aria-label={tt(m.ordem)}>
          {ORDERS.map((o) => (
            <option key={o.id} value={o.id}>{tt(o.label)}</option>
          ))}
        </select>
        <div className="flex flex-wrap gap-1">
          {CRITERIOS.map((c) => {
            const i = f.criterios.indexOf(c.id);
            return (
              <Chip key={c.id} on={i >= 0} onClick={() => toggleCrit(c.id)}>
                {i >= 0 && <span className="tnum text-brand">{i + 1}</span>}
                {tt(c.label)}
              </Chip>
            );
          })}
        </div>
      </FilterBlock>

      <FilterBlock title={tt(m.marcacoes)}>
        <div className="flex flex-wrap gap-1">
          {FLAGS.map((x) => (
            <Chip key={x.id} on={!!f.flags[x.id]} onClick={() => set({ flags: { ...f.flags, [x.id]: !f.flags[x.id] } })} title={"title" in x ? tt(x.title) : undefined}>
              {tt(x.label)}
            </Chip>
          ))}
        </div>
      </FilterBlock>

      <FilterBlock
        title={tt(m.tipos, { n: f.elementos.length ? ` (${f.elementos.length})` : "" })}
        aside={
          f.elementos.length > 1 ? (
            <button type="button" className="text-[11px] font-semibold text-brand" onClick={() => set({ tiposUnidos: !f.tiposUnidos })} title={tt(m.tiposTitle)}>
              {f.tiposUnidos ? tt(m.todosJuntos) : tt(m.qualquerUm)}
            </button>
          ) : null
        }
        hint={f.elementos.length > 1 ? (f.tiposUnidos ? tt(m.soTodos) : tt(m.deQualquer)) : undefined}
      >
        <div className="flex flex-wrap gap-1">
          {TYPES.map((t) => (
            <Chip key={t} on={f.elementos.includes(t)} onClick={() => toggleType(t)} color={TYPE_COLOR[t]}>
              <span className="size-2 rounded-full" style={{ background: TYPE_COLOR[t] }} aria-hidden />
              {TYPE_PT[t] ? tt(TYPE_PT[t]) : t}
            </Chip>
          ))}
        </div>
      </FilterBlock>

      <FilterBlock title={tt(m.faixas)}>
        <div className="space-y-1.5">
          <RangeField label={tt(m.nivel)} min={r("nivelMin")} max={r("nivelMax")} onMin={setR("nivelMin")} onMax={setR("nivelMax")} />
          <RangeField label={tt(m.potencia)} min={r("potenciaMin")} max={r("potenciaMax")} onMin={setR("potenciaMin")} onMax={setR("potenciaMax")} placeholder={["1", "5"]} />
          <RangeField label={tt(m.qualidade)} min={r("qualidadeMin")} max={r("qualidadeMax")} onMin={setR("qualidadeMin")} onMax={setR("qualidadeMax")} decimal placeholder={["0,8", "1,8"]} />
          <RangeField label={tt(m.nota)} min={r("notaMin")} max={r("notaMax")} onMin={setR("notaMin")} onMax={setR("notaMax")} decimal placeholder={["0", "10"]} />
          <RangeField label={tt(m.preco)} min={r("precoMin")} max={r("precoMax")} onMin={setR("precoMin")} onMax={setR("precoMax")} />
        </div>
      </FilterBlock>

      <details className="group border-t border-line" open={ivOn > 0}>
        <summary className="flex cursor-pointer items-center justify-between px-4 py-3 text-[11px] font-bold uppercase tracking-wider text-mute hover:text-fg">
          {tt(m.ivsStat, { n: ivOn ? `(${ivOn})` : "" })}
          <span className="text-[10px] font-medium normal-case tracking-normal">{tt(m.umA32)}</span>
        </summary>
        <div className="space-y-1.5 px-4 pb-3">
          {IVS.map((s) => (
            <RangeField key={s.id} label={s.label} min={r(s.keys[0])} max={r(s.keys[1])} onMin={setR(s.keys[0])} onMax={setR(s.keys[1])} placeholder={["1", "32"]} />
          ))}
        </div>
      </details>

      <div className="flex flex-wrap gap-2 border-t border-line p-3">
        <button className="btn flex-1" type="button" onClick={onReset}>
          <RotateCcw className="size-4" /> {tt(m.limpar)}
        </button>
        <button className="btn flex-1" type="button" onClick={onAlert} title={tt(m.avisarTitle)}>
          <Bell className="size-4" /> {tt(m.avisar)}
        </button>
      </div>
    </div>
  );
}

const nota = (f: Record<string, unknown>) => (typeof f.nota === "number" ? f.nota : null);

/** Vitrine de Pokémon com os filtros do jogo num painel lateral e a lista densa ao lado. */
export function PokemonTab() {
  const tt = useT();
  const openSheet = useSheet();
  const nav = useMarketNav();
  const [moeda, setMoeda] = usePref<MoedaSel>("mercado.pokemon.moeda", ["gold", "orb", "all"], "gold");
  const [f, setF] = useState<Filters>(loadFilters);
  const [page, setPage] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [buy, setBuy] = useState<Listing | null>(null);
  const [alert, setAlert] = useState(false);
  const [fetchedAt, setFetchedAt] = useState(Date.now());
  useEscape(() => setDrawer(false), drawer);
  useScrollLock(drawer);
  const applied = useDebounced(f, 450);
  const key = JSON.stringify(applied);

  useEffect(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(f));
    } catch {
      /* sem armazenamento */
    }
  }, [f]);
  const set = (p: Partial<Filters>) => {
    setF((cur) => ({ ...cur, ...p }));
    setPage(0);
  };

  const res = useAsync(
    async () => {
      const ask = (m: Moeda) => marketApi.vitrine(toQuery(applied, m, page));
      const more = (r: { total: number | null; perPage: number | null; listings: Listing[] }) =>
        r.total != null ? (page + 1) * (r.perPage ?? 24) < r.total : r.listings.length >= (r.perPage ?? 24);
      const r =
        moeda === "all"
          ? await Promise.all([ask("orb"), ask("gold")]).then(([o, g]) => ({ ...o, total: (o.total ?? 0) + (g.total ?? 0), listings: [...o.listings, ...g.listings], more: more(o) || more(g) }))
          : await ask(moeda).then((x) => ({ ...x, more: more(x) }));
      setFetchedAt(Date.now());
      return r;
    },
    [moeda, key, page],
    { every: 20000 },
  );
  useTick();
  const drift = res.data ? res.data.now - fetchedAt : 0;
  const rows = res.data?.listings ?? [];
  const n = activeCount(f);
  const chips = useMemo(() => {
    const out: { label: string; clear: () => void }[] = [];
    for (const t of f.elementos) out.push({ label: TYPE_PT[t] ? tt(TYPE_PT[t]) : t, clear: () => set({ elementos: f.elementos.filter((x) => x !== t) }) });
    for (const x of FLAGS) if (f.flags[x.id]) out.push({ label: tt(x.label), clear: () => set({ flags: { ...f.flags, [x.id]: false } }) });
    for (const k of RANGE_KEYS) {
      const v = f.ranges[k];
      if (v) out.push({ label: `${k.replace(/(Min|Max)$/, "").replace(/^iv/, "IV ")} ${k.endsWith("Min") ? "≥" : "≤"} ${v}`, clear: () => set({ ranges: { ...f.ranges, [k]: "" } }) });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, tt]);

  const panel = (
    <FilterPanel
      f={f}
      set={set}
      moeda={moeda}
      setMoeda={(m) => {
        setMoeda(m);
        setPage(0);
      }}
      onReset={() => set({ ...EMPTY })}
      onAlert={() => setAlert(true)}
    />
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto rounded-card [scrollbar-width:thin]">{panel}</div>
      </aside>

      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn lg:hidden" type="button" data-active={n > 0} onClick={() => setDrawer(true)} aria-label={tt(m.filtros)}>
            <SlidersHorizontal className="size-4" /> {tt(m.filtros)} {n ? <span className="tnum">({n})</span> : null}
          </button>
          <p className="text-sm text-mute">
            {res.data?.total != null ? (
              tt(m.anuncios, { n: fmtInt(res.data.total) })
            ) : res.loading ? (
              tt(m.consultando)
            ) : null}
          </p>
          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {chips.map((c) => (
                <button key={c.label} type="button" onClick={c.clear} className="inline-flex items-center gap-1 rounded-full bg-tile px-2 py-0.5 text-xs text-fg hover:bg-raised" aria-label={tt(m.tirarFiltro, { v: c.label })}>
                  {c.label} <X className="size-3" />
                </button>
              ))}
            </div>
          )}
        </div>

        {res.loading && !res.data ? (
          <Loading text={tt(m.consultandoVitrine)} />
        ) : res.error && !res.data ? (
          <ErrorBox error={res.error} onRetry={res.reload} />
        ) : rows.length === 0 ? (
          <p className="card p-8 text-center text-sm text-mute">{tt(m.nenhum)}</p>
        ) : (
          <>
            <div className="card overflow-hidden">
              <div className="hidden grid-cols-[minmax(0,1fr)_4.5rem_4rem_3.5rem_3rem_3.5rem_7.5rem_7rem] gap-2 border-b border-line bg-tile/60 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-mute xl:grid">
                <span>{tt(m.colPokemon)}</span>
                <span className="text-right">{tt(m.nivel)}</span>
                <span className="text-right">{tt(m.nota)}</span>
                <span className="text-right">IV</span>
                <span className="text-right"><AbbrTip label="P" text={tt(m.pTip)} /></span>
                <span className="text-right"><AbbrTip label={tt(m.colQual)} text={tt(m.qualTip)} /></span>
                <span className="text-right">{tt(m.preco)}</span>
                <span />
              </div>
              <ul className="divide-y divide-line">
                {rows.map((l) => {
                  const fi = (l.ficha ?? {}) as Record<string, unknown> & NonNullable<Listing["ficha"]>;
                  const wait = secondsUntil(l.compravelEm, drift);
                  const nm = fi.nome ?? "Pokémon";
                  return (
                    <li key={`${l.moeda}-${l.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 py-2 sm:px-3 xl:grid-cols-[minmax(0,1fr)_4.5rem_4rem_3.5rem_3rem_3.5rem_7.5rem_7rem]">
                      <div
                        className="-m-1 flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg p-1 transition-colors hover:bg-tile"
                        aria-label={tt(m.abrirFicha, { v: nm })}
                        {...sheetTrigger(() => openSheet({ kind: "pokemon", pokemon: { ...fi, dono: l.vendedor }, listing: { id: l.id, price: l.preco, currency: l.moeda === "orb" ? ("orb" as const) : ("gold" as const), qty: l.qtd } }))}
                      >
                        <PokemonSprite looktype={lookOf(fi as never)} size={48} />
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-baseline gap-x-1.5 leading-tight">
                            <span className="break-words text-[15px] font-semibold">{nm}</span>
                            {fi.shiny && <ShinyMark />}
                            <span className="shrink-0 text-xs text-mute xl:hidden">{tt(m.nv, { n: fi.level ?? "?" })}</span>
                          </p>
                          <PokemonSelos pk={fi as never} className="mt-1 xl:hidden" />
                          <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-mute">
                            {(fi.tipos ?? []).map((t) => (
                              <span key={t} className="inline-flex items-center gap-1">
                                <span className="size-1.5 rounded-full" style={{ background: TYPE_COLOR[t] }} aria-hidden />
                                {TYPE_PT[t] ? tt(TYPE_PT[t]) : t}
                              </span>
                            ))}
                            <span className="truncate">· {l.vendedor}</span>
                          </p>
                          {wait > 0 && <p className="tnum text-xs text-warning">{tt(m.liberaEm, { t: fmtCountdown(wait) })}</p>}
                        </div>
                      </div>
                      <span className="tnum hidden text-right text-sm xl:block">{fi.level != null ? fmtInt(fi.level) : "—"}</span>
                      <span className="tnum hidden text-right text-sm font-semibold xl:block">{fmtDec(nota(fi), 3)}</span>
                      <span className="tnum hidden text-right text-sm xl:block">{fi.ivTotal ?? "—"}</span>
                      <span className="tnum hidden text-right text-sm xl:block">{fi.potencia ? `P${fi.potencia}` : "—"}</span>
                      <span className="tnum hidden text-right text-sm xl:block">{fmtDec(fi.quality ?? null, 2)}</span>
                      <span className="hidden justify-end xl:flex">
                        <Money v={l.preco} moeda={l.moeda} short className="text-[15px] font-semibold" />
                      </span>
                      <div className="flex shrink-0 flex-col items-end gap-1.5 xl:flex-row xl:items-center xl:justify-end xl:gap-1">
                        <span className="xl:hidden">
                          <Money v={l.preco} moeda={l.moeda} short className="text-[15px] font-semibold" />
                        </span>
                        <div className="flex gap-1">
                          <button className="btn !px-2" onClick={() => nav.openWith("worth", l)} title={tt(m.valeTitle)} aria-label={tt(m.valeAria, { v: nm })}>
                            <Scale className="size-4" />
                          </button>
                          <button className="btn !px-2" onClick={() => nav.openWith("price", l)} title={tt(m.precTitle)} aria-label={tt(m.precAria, { v: nm })}>
                            <Tags className="size-4" />
                          </button>
                          <button className="btn !px-2.5" data-active="true" onClick={() => setBuy(l)} aria-label={tt(m.comprarNm, { v: nm })} title={tt(m.comprar)}>
                            <ShoppingCart className="size-4" />
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-line bg-tile/40 px-3 py-2 text-[11px] text-mute">{tt(m.legendaSelos)}</p>
            </div>
            <Pager page={page} onPage={setPage} hasMore={!!res.data?.more} />
          </>
        )}
      </div>

      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/50 lg:hidden" onClick={() => setDrawer(false)}>
            <div className="h-full w-[min(22rem,92vw)] overflow-y-auto bg-void p-3" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={tt(m.filtrosVitrine)}>
              <div className="mb-2 flex items-center justify-between">
                <p className="section-title">{tt(m.filtros)}</p>
                <button className="btn !px-2" onClick={() => setDrawer(false)} aria-label={tt(m.fechar)}>
                  <X className="size-4" />
                </button>
              </div>
              {panel}
            </div>
          </div>
        )}
        {buy && <BuyDialog listing={buy} name={buy.ficha?.nome ?? "Pokémon"} onClose={() => setBuy(null)} onDone={() => void res.reload()} />}
        {alert && (
          <RuleDialog
            kind="alert"
            preset={{
              target: "pokemon", busca: f.busca.trim(), elemento: f.elementos[0] ?? "", so_shiny: !!f.flags.soShiny, so_p5: !!f.flags.soP5,
              iv_min: null, nivel_min: parseNum(f.ranges.nivelMin ?? ""), moeda: moeda === "all" ? "gold" : moeda,
            }}
            onClose={() => setAlert(false)}
            onSaved={() => setAlert(false)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
