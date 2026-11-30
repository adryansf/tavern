import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Crosshair, Loader2, Lock, Search, Swords, Timer, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BestHuntCard } from "@/components/BestHuntCard";
import { HuntRow, TypeChip } from "@/components/HuntRow";
import { PokemonSprite } from "@/components/Sprites";
import { actions, useCreatures, useHuntCatalog, type Creature, type Hunt, type OutlandTier } from "@/lib/actions";
import { useEscape } from "@/lib/escape";
import { computeBestHuntSlug, type HuntOrder, type HuntSimOptions, rankLines, useBestHunts } from "@/lib/huntAdvisor";
import { locale, msgs, useT, type StrMsg } from "@/lib/i18n";
import { usePref } from "@/lib/prefs";
import { inRegion, REGIONS, regionOfHunt } from "@/lib/regions";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { effectiveness, matchup, TYPE_COLOR, TYPE_NAME, TYPES } from "@/lib/typeChart";
import { fmtInt } from "@/lib/utils";

const M = msgs({
  nivelOutland: { pt: "Nível de Outland", en: "Outland level", es: "Nivel de Outland" },
  outlandDesc: {
    pt: "Quanto maior o nível, mais itens raros caem. Vale para a conta escolhida.",
    en: "The higher the level, the more rare items drop. Applies to the selected account.",
    es: "Cuanto mayor el nivel, más ítems raros caen. Vale para la cuenta elegida.",
  },
  pedeNivel: { pt: "Pede nível {n} de treinador", en: "Requires trainer level {n}", es: "Requiere nivel {n} de entrenador" },
  itensRaros: { pt: "{r}: itens raros ×{x}", en: "{r}: rare items ×{x}", es: "{r}: ítems raros ×{x}" },
  nv: { pt: "Nv {n}", en: "Lv {n}", es: "Nv {n}" },
  raros: { pt: "raros ×{x}", en: "rare ×{x}", es: "raros ×{x}" },
  passeMouse: {
    pt: "Passe o mouse (ou toque) numa área da lista para ver as fraquezas e os drops.",
    en: "Hover (or tap) an area in the list to see weaknesses and drops.",
    es: "Pasa el mouse (o toca) un área de la lista para ver las debilidades y los drops.",
  },
  areaInfo: {
    pt: (v: { area: string; nv: string; n: number }) => <>{v.area} · Nv <span className="tnum">{v.nv}</span> · {v.n} espécie(s)</>,
    en: (v: { area: string; nv: string; n: number }) => <>{v.area} · Lv <span className="tnum">{v.nv}</span> · {v.n} species</>,
    es: (v: { area: string; nv: string; n: number }) => <>{v.area} · Nv <span className="tnum">{v.nv}</span> · {v.n} especie(s)</>,
  },
  carregandoDados: { pt: "Carregando dados do jogo…", en: "Loading game data…", es: "Cargando datos del juego…" },
  fracoA: { pt: "Fraco a", en: "Weak to", es: "Débil a" },
  resisteA: { pt: "Resiste a", en: "Resists", es: "Resiste a" },
  podeDropar: { pt: "Pode dropar", en: "Can drop", es: "Puede dropear" },
  todasRegioes: { pt: "Todas as regiões", en: "All regions", es: "Todas las regiones" },
  todasRegioesMin: { pt: "todas as regiões", en: "all regions", es: "todas las regiones" },
  aConta: { pt: "A conta", en: "The account", es: "La cuenta" },
  agoraCaca: { pt: "{nick} agora caça em {area}.", en: "{nick} is now hunting in {area}.", es: "{nick} ahora caza en {area}." },
  huntFixada: {
    pt: " Hunt fixada: o Auto-Hunt foi desligado para não desfazer a troca.",
    en: " Hunt pinned: Auto-Hunt was turned off so it doesn't undo the change.",
    es: " Hunt fijada: el Auto-Hunt se desactivó para no deshacer el cambio.",
  },
  naoAceitou: {
    pt: "O jogo não aceitou a troca. A conta pode estar em combate (espere alguns segundos) ou sem o nível da área.",
    en: "The game didn't accept the change. The account may be in combat (wait a few seconds) or below the area's level.",
    es: "El juego no aceptó el cambio. La cuenta puede estar en combate (espera unos segundos) o sin el nivel del área.",
  },
  naoTrocouHunt: { pt: "Não foi possível trocar de hunt.", en: "Couldn't change hunt.", es: "No se pudo cambiar de hunt." },
  saiuCombate: {
    pt: "{nick} saiu do combate e agora caça em {area}.",
    en: "{nick} left combat and is now hunting in {area}.",
    es: "{nick} salió del combate y ahora caza en {area}.",
  },
  novaArea: { pt: "a nova área", en: "the new area", es: "la nueva área" },
  naoAceitouVarias: {
    pt: "O jogo não aceitou a troca depois de várias tentativas. Peça de novo.",
    en: "The game didn't accept the change after several tries. Try again.",
    es: "El juego no aceptó el cambio después de varios intentos. Pídelo de nuevo.",
  },
  naoAceitouTier: {
    pt: "O jogo não aceitou a troca. A conta pode estar em combate (espere alguns segundos) e tente de novo.",
    en: "The game didn't accept the change. The account may be in combat (wait a few seconds) and try again.",
    es: "El juego no aceptó el cambio. La cuenta puede estar en combate (espera unos segundos) e inténtalo de nuevo.",
  },
  naoTrocouTier: { pt: "Não foi possível trocar o nível de Outland.", en: "Couldn't change the Outland level.", es: "No se pudo cambiar el nivel de Outland." },
  naoCancelou: { pt: "Não foi possível cancelar.", en: "Couldn't cancel.", es: "No se pudo cancelar." },
  escolhaConta: { pt: "Escolha uma conta.", en: "Choose an account.", es: "Elige una cuenta." },
  autoVai: {
    pt: "{nick} agora está em hunt Automática: vai para {area}.",
    en: "{nick} is now on Automatic hunt: heading to {area}.",
    es: "{nick} ahora está en hunt Automática: va a {area}.",
  },
  auto: { pt: "{nick} agora está em hunt Automática.", en: "{nick} is now on Automatic hunt.", es: "{nick} ahora está en hunt Automática." },
  conectando: {
    pt: "Conectando às contas… Assim que a primeira responder, ela aparece aqui.",
    en: "Connecting to accounts… As soon as the first one responds, it shows up here.",
    es: "Conectando a las cuentas… En cuanto la primera responda, aparecerá aquí.",
  },
  contaCacar: { pt: "Conta que vai caçar", en: "Account that will hunt", es: "Cuenta que va a cazar" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  offlineTag: { pt: "(offline)", en: "(offline)", es: "(offline)" },
  localAtual: {
    pt: (v: { label: string; center: boolean }) => <>Local atual: <b className={`font-semibold ${v.center ? "text-success" : "text-fg"}`}>{v.label}</b></>,
    en: (v: { label: string; center: boolean }) => <>Current location: <b className={`font-semibold ${v.center ? "text-success" : "text-fg"}`}>{v.label}</b></>,
    es: (v: { label: string; center: boolean }) => <>Ubicación actual: <b className={`font-semibold ${v.center ? "text-success" : "text-fg"}`}>{v.label}</b></>,
  },
  cacandoEm: {
    pt: (v: { nome: string }) => <>Caçando em <b className="font-semibold text-fg">{v.nome}</b></>,
    en: (v: { nome: string }) => <>Hunting in <b className="font-semibold text-fg">{v.nome}</b></>,
    es: (v: { nome: string }) => <>Cazando en <b className="font-semibold text-fg">{v.nome}</b></>,
  },
  naoOnline: {
    pt: "{nick} não está online agora: dá para ver o mapa, mas só dá para trocar de hunt com a conta conectada.",
    en: "{nick} isn't online right now: you can view the map, but you can only change hunts while the account is connected.",
    es: "{nick} no está online ahora: puedes ver el mapa, pero solo puedes cambiar de hunt con la cuenta conectada.",
  },
  regiao: { pt: "Região", en: "Region", es: "Región" },
  todas: { pt: "Todas", en: "All", es: "Todas" },
  asRegioes: { pt: "as regiões", en: "regions", es: "las regiones" },
  buscarPh: { pt: "Buscar área ou Pokémon…", en: "Search area or Pokémon…", es: "Buscar área o Pokémon…" },
  buscar: { pt: "Buscar área ou Pokémon", en: "Search area or Pokémon", es: "Buscar área o Pokémon" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  soLiberadasTitle: {
    pt: "Só as áreas que o nível da conta já alcança (vale também para a Melhor hunt)",
    en: "Only areas the account's level already reaches (also applies to Best hunt)",
    es: "Solo las áreas que el nivel de la cuenta ya alcanza (vale también para la Mejor hunt)",
  },
  soLiberadas: { pt: "Só liberadas", en: "Unlocked only", es: "Solo desbloqueadas" },
  areasEm: { pt: "{n} áreas em {r}", en: "{n} areas in {r}", es: "{n} áreas en {r}" },
  tipos: { pt: "Tipos", en: "Types", es: "Tipos" },
  limpar: { pt: "Limpar", en: "Clear", es: "Limpiar" },
  comoUsar: { pt: "Como usar os tipos", en: "How to use the types", es: "Cómo usar los tipos" },
  emCombate: {
    pt: (v: { nick: string; area: string }) => <>{v.nick} está em combate. Assim que puder sair, troca para <b>{v.area}</b></>,
    en: (v: { nick: string; area: string }) => <>{v.nick} is in combat. As soon as it can leave, it switches to <b>{v.area}</b></>,
    es: (v: { nick: string; area: string }) => <>{v.nick} está en combate. En cuanto pueda salir, cambia a <b>{v.area}</b></>,
  },
  faltam: {
    pt: (v: { s: string }) => <> (faltam ~<span className="tnum">{v.s}</span>)</>,
    en: (v: { s: string }) => <> (~<span className="tnum">{v.s}</span> left)</>,
    es: (v: { s: string }) => <> (faltan ~<span className="tnum">{v.s}</span>)</>,
  },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  enviando: { pt: "Enviando a troca para o jogo…", en: "Sending the change to the game…", es: "Enviando el cambio al juego…" },
  naoCarregou: { pt: "Não foi possível carregar o mapa ({e}).", en: "Couldn't load the map ({e}).", es: "No se pudo cargar el mapa ({e})." },
  carregandoMapa: { pt: "Carregando o mapa…", en: "Loading the map…", es: "Cargando el mapa…" },
  semAreas: {
    pt: "O jogo ainda não enviou as áreas. Aguarde a conta terminar de conectar.",
    en: "The game hasn't sent the areas yet. Wait for the account to finish connecting.",
    es: "El juego aún no envió las áreas. Espera a que la cuenta termine de conectarse.",
  },
  nenhumaArea: { pt: "Nenhuma área com esses filtros.", en: "No areas match these filters.", es: "Ningún área con esos filtros." },
  regiaoSemAreas: { pt: "{r} ainda não tem áreas no jogo.", en: "{r} doesn't have areas in the game yet.", es: "{r} aún no tiene áreas en el juego." },
  analise: { pt: "Análise da área", en: "Area analysis", es: "Análisis del área" },
  fecharAnalise: { pt: "Fechar análise da área", en: "Close area analysis", es: "Cerrar análisis del área" },
  cacando: { pt: "Caçando aqui", en: "Hunting here", es: "Cazando aquí" },
  naFila: { pt: "Na fila", en: "Queued", es: "En cola" },
  trancadaNv: { pt: "Trancada · libera no Nv {n}", en: "Locked · unlocks at Lv {n}", es: "Bloqueada · se desbloquea en Nv {n}" },
  cacarAqui: { pt: "Caçar aqui", en: "Hunt here", es: "Cazar aquí" },
  precisaOnline: { pt: "Conta offline", en: "Account offline", es: "Cuenta offline" },
});

const EASE = [0.22, 1, 0.36, 1] as const;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const mult = (n: number) => n.toLocaleString(locale(), { maximumFractionDigits: 20, useGrouping: false });

/**
 * Nível de Outland da conta (o mesmo seletor do mapa do jogo): quanto maior, mais raros caem.
 * Cada nível pede um nível de treinador; os que a conta ainda não alcança ficam trancados.
 */
function OutlandTiers({ tiers, current, level, canChange, busy, onPick }: { tiers: OutlandTier[]; current: number; level: number; canChange: boolean; busy: boolean; onPick: (t: OutlandTier) => void }) {
  const tl = useT();
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <span className="label">{tl(M.nivelOutland)}</span>
        <span className="text-xs text-mute">{tl(M.outlandDesc)}</span>
      </div>
      <div className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-1" role="radiogroup" aria-label={tl(M.nivelOutland)}>
        {tiers.map((t) => {
          const locked = level < t.nivel;
          const on = t.tier === current;
          return (
            <button
              key={t.tier}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={locked || (!on && (!canChange || busy))}
              className="btn shrink-0 flex-col !gap-0 !py-1.5"
              data-active={on}
              onClick={() => !on && onPick(t)}
              title={locked ? tl(M.pedeNivel, { n: fmtInt(t.nivel) }) : tl(M.itensRaros, { r: t.rotulo, x: mult(t.mult) })}
            >
              <span className="flex items-center gap-1">
                {locked && <Lock className="size-3 opacity-70" aria-hidden />}
                {t.rotulo}
              </span>
              <span className="tnum text-[10px] font-semibold opacity-70">{locked ? tl(M.nv, { n: fmtInt(t.nivel) }) : tl(M.raros, { x: mult(t.mult) })}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

type Mode = "own" | "weak" | "strong";
const HUNT_ORDERS: readonly HuntOrder[] = ["xp", "xpTreinador", "ouro", "shiny", "fragmento"];
const MODES: { id: Mode; label: StrMsg; hint: StrMsg }[] = [
  {
    id: "own",
    label: { pt: "Do tipo", en: "Of type", es: "Del tipo" },
    hint: { pt: "Áreas com Pokémon desses tipos", en: "Areas with Pokémon of these types", es: "Áreas con Pokémon de esos tipos" },
  },
  {
    id: "weak",
    label: { pt: "Fraco contra", en: "Weak against", es: "Débil contra" },
    hint: {
      pt: "Áreas cujos Pokémon são fracos (×2 ou mais) a esses tipos",
      en: "Areas whose Pokémon are weak (×2 or more) to these types",
      es: "Áreas cuyos Pokémon son débiles (×2 o más) a esos tipos",
    },
  },
  {
    id: "strong",
    label: { pt: "Forte contra", en: "Strong against", es: "Fuerte contra" },
    hint: {
      pt: "Áreas cujos Pokémon resistem (×0,5 ou menos) a esses tipos",
      en: "Areas whose Pokémon resist (×0.5 or less) these types",
      es: "Áreas cuyos Pokémon resisten (×0,5 o menos) esos tipos",
    },
  },
];

function matches(h: Hunt, creatures: Record<string, Creature> | null, q: string, types: string[], mode: Mode) {
  if (q) {
    const hay = [h.nome, ...h.especies.map((e) => e.nome)].join(" ").toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (!types.length) return true;
  if (!creatures) return true; // ainda carregando: não esconde nada
  return h.especies.some((e) => {
    const t = creatures[String(e.pokeId)]?.t ?? [];
    if (mode === "own") return t.some((x) => types.includes(x));
    if (mode === "weak") return types.some((a) => effectiveness(a, t) > 1);
    return types.some((a) => effectiveness(a, t) < 1);
  });
}

type Status = { slug: string; state: "sending" | "ok" | "ignored" | "err" | "queued"; text?: string } | null;

/** Segundos restantes arredondados para cima ("3 s"). */
const secs = (ms: number) => `${Math.max(1, Math.ceil(ms / 1000))} s`;

/** Painel de análise da área: espécies, fraquezas, resistências e drops (dados públicos do jogo). */
function Analyser({ hunt, creatures }: { hunt: Hunt | null; creatures: Record<string, Creature> | null }) {
  const tl = useT();
  if (!hunt) {
    return (
      <div className="flex h-full min-h-40 flex-col items-center justify-center gap-2 px-4 text-center text-sm text-mute">
        <Swords className="size-7 text-edge/70" aria-hidden />
        {tl(M.passeMouse)}
      </div>
    );
  }
  const species = [...hunt.especies].sort((a, b) => b.pontos - a.pontos);
  const drops = new Set<string>();
  for (const e of species) for (const d of creatures?.[String(e.pokeId)]?.l ?? []) drops.add(d);
  return (
    <motion.div key={hunt.slug} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22, ease: EASE }} className="space-y-3">
      <div>
        <h3 className="text-lg font-bold leading-tight">{hunt.nome}</h3>
        <p className="text-xs text-mute">
          {tl(M.areaInfo, { area: cap(hunt.area), nv: fmtInt(hunt.nivel), n: species.length })}
        </p>
      </div>
      {!creatures && <p className="text-sm text-mute">{tl(M.carregandoDados)}</p>}
      {species.map((e) => {
        const c = creatures?.[String(e.pokeId)];
        const m = c ? matchup(c.t) : null;
        return (
          <section key={e.pokeId} className="border-t border-line pt-2">
            <div className="flex items-center gap-2">
              <PokemonSprite looktype={c?.lk} size={36} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{e.nome}</div>
                <div className="mt-0.5 flex gap-1">{c?.t.map((t) => <TypeChip key={t} type={t} />)}</div>
              </div>
            </div>
            {m && (
              <dl className="mt-2 space-y-1.5 text-xs">
                <div>
                  <dt className="mb-1 font-medium text-mute">{tl(M.fracoA)}</dt>
                  <dd className="flex flex-wrap gap-1">{m.weak.length ? m.weak.map((w) => <TypeChip key={w.type} type={w.type} mult={w.mult} />) : <span className="text-mute">—</span>}</dd>
                </div>
                <div>
                  <dt className="mb-1 font-medium text-mute">{tl(M.resisteA)}</dt>
                  <dd className="flex flex-wrap gap-1">{m.resist.length ? m.resist.map((w) => <TypeChip key={w.type} type={w.type} mult={w.mult} />) : <span className="text-mute">—</span>}</dd>
                </div>
              </dl>
            )}
          </section>
        );
      })}
      {drops.size > 0 && (
        <section className="border-t border-line pt-2">
          <div className="mb-1.5 text-xs font-medium text-mute">{tl(M.podeDropar)}</div>
          <ul className="flex flex-wrap gap-1">
            {[...drops].slice(0, 24).map((d) => (
              <li key={d} className="rounded-full bg-tile px-2 py-0.5 text-xs">
                {d}
              </li>
            ))}
          </ul>
        </section>
      )}
    </motion.div>
  );
}

/** Aba Mapa: escolhe uma conta, navega pelas áreas do jogo e manda a conta caçar em uma delas. */
export function MapaView() {
  const tl = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const [picked, setPicked] = useState("");
  const selected = ids.includes(picked) ? picked : (ids.find((i) => accounts[i]?.status === "online") ?? ids[0] ?? "");
  const acc = accounts[selected];
  const { data: cat, error } = useHuntCatalog(selected || null);
  const creatures = useCreatures();

  const [area, setArea] = useState("");
  const [query, setQuery] = useState("");
  const [types, setTypes] = useState<string[]>([]);
  const [mode, setMode] = usePref<Mode>("mapa.modo", ["own", "weak", "strong"], "own");
  // Filtro único de "só liberadas": vale para a Melhor hunt e para a lista de áreas.
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [order, setOrder] = usePref<HuntOrder>("mapa.ordem", HUNT_ORDERS, "xp");
  const [simOptions, setSimOptions] = useState<HuntSimOptions>({});
  const patchSimOptions = useCallback((patch: Partial<HuntSimOptions>) => {
    setSimOptions((prev) => ({ ...prev, ...patch }));
  }, []);
  const [tierMsg, setTierMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [tierBusy, setTierBusy] = useState(false);

  useEscape(() => setMobileSheetOpen(false), mobileSheetOpen);

  const inspectHunt = useCallback((slug: string) => {
    setFocus(slug);
    if (window.innerWidth < 1024) setMobileSheetOpen(true);
  }, []);

  const level = acc?.level ?? cat?.level ?? 0;
  const currentSlug = acc?.location?.inCenter ? null : (acc?.hunt?.slug ?? cat?.current ?? null);
  const online = acc?.status === "online";
  // Melhor hunt para o Pokémon equipado: recalcula quando ele (ou o nível) muda.
  const best = useBestHunts(selected || null, `${acc?.pokemon?.name}|${acc?.pokemon?.level}|${acc?.level}`, online, simOptions);
  const rankBySlug = useMemo(() => new Map(rankLines(best.data?.lines, order).slice(0, 3).map((l, i) => [l.slug, i + 1] as const)), [best.data, order]);

  // Região inicial: a da hunt atual da conta (ou Kanto). As dez regiões do jogo ficam sempre à vista, mais "Todas".
  // É o único filtro de região da tela: vale para a Melhor hunt (e o "Usar no Auto-Hunt") e para a lista de áreas.
  const currentArea = regionOfHunt(cat?.hunts.find((h) => h.slug === currentSlug))?.id;
  useEffect(() => {
    if (!area && cat?.hunts.length) setArea(currentArea ?? REGIONS[0].id);
  }, [area, currentArea, cat]);
  const allRegions = area === "all";
  const region = REGIONS.find((r) => r.id === area) ?? REGIONS[0];
  const regionLabel = allRegions ? tl(M.todasRegioesMin) : region.label;

  const q = query.trim().toLowerCase();
  const list = useMemo(
    () =>
      (cat?.hunts ?? [])
        .filter((h) => (allRegions || inRegion(h, region)) && (!onlyOpen || h.nivel <= level) && matches(h, creatures, q, types, mode))
        .sort((a, b) => a.nivel - b.nivel || a.nome.localeCompare(b.nome)),
    [cat, allRegions, region, onlyOpen, level, creatures, q, types, mode],
  );
  const focused = useMemo(() => cat?.hunts.find((h) => h.slug === (focus ?? currentSlug)) ?? null, [cat, focus, currentSlug]);

  const hunt = useCallback(
    async (h: Hunt) => {
      if (!selected) return;
      setStatus({ slug: h.slug, state: "sending" });
      try {
        const r = await actions.selectHunt(selected, h.slug);
        if (r.queued) {
          setStatus({ slug: h.slug, state: "queued" });
          return;
        }
        setStatus(
          r.confirmed
            ? {
                slug: h.slug,
                state: "ok",
                text: tl(M.agoraCaca, { nick: acc?.nick ?? tl(M.aConta), area: h.nome }) + (r.autoHuntOff ? tl(M.huntFixada) : ""),
              }
            : { slug: h.slug, state: "ignored", text: tl(M.naoAceitou) },
        );
      } catch (e) {
        setStatus({ slug: h.slug, state: "err", text: e instanceof Error ? e.message : tl(M.naoTrocouHunt) });
      }
    },
    [selected, acc?.nick, tl],
  );
  useEffect(() => {
    if (status?.state !== "ok") return;
    const t = setTimeout(() => setStatus(null), 5000);
    return () => clearTimeout(t);
  }, [status]);

  // Fila: a hunt que espera a trava de combate acabar (vem do servidor, então sobrevive a trocar de aba).
  const pendingSlug = acc?.huntPending?.slug ?? (status?.state === "queued" ? status.slug : null);
  const pendingName = acc?.huntPending?.name ?? cat?.hunts.find((h) => h.slug === pendingSlug)?.nome ?? "";
  const seenPending = useRef(false);
  useEffect(() => {
    if (status?.state !== "queued") {
      seenPending.current = false;
      return;
    }
    if (acc?.huntPending?.slug === status.slug) {
      seenPending.current = true;
    } else if (acc?.hunt?.slug === status.slug) {
      setStatus({ slug: status.slug, state: "ok", text: tl(M.saiuCombate, { nick: acc.nick, area: pendingName || tl(M.novaArea) }) });
    } else if (seenPending.current) {
      setStatus({ slug: status.slug, state: "ignored", text: tl(M.naoAceitouVarias) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, acc?.huntPending?.slug, acc?.hunt?.slug, acc?.nick, pendingName]);

  const pickTier = useCallback(
    async (t: OutlandTier) => {
      if (!selected) return;
      setTierBusy(true);
      setTierMsg(null);
      try {
        const r = await actions.selectOutlandTier(selected, t.tier);
        setTierMsg(
          r.confirmed
            ? { ok: true, text: tl(M.agoraCaca, { nick: acc?.nick ?? tl(M.aConta), area: t.rotulo }) }
            : { ok: false, text: tl(M.naoAceitouTier) },
        );
      } catch (e) {
        setTierMsg({ ok: false, text: e instanceof Error ? e.message : tl(M.naoTrocouTier) });
      } finally {
        setTierBusy(false);
      }
    },
    [selected, acc?.nick, tl],
  );
  useEffect(() => {
    if (!tierMsg?.ok) return;
    const t = setTimeout(() => setTierMsg(null), 5000);
    return () => clearTimeout(t);
  }, [tierMsg]);

  const cancelQueue = useCallback(async () => {
    if (!selected) return;
    setStatus(null);
    try {
      await actions.cancelHuntQueue(selected);
    } catch (e) {
      setStatus({ slug: "", state: "err", text: e instanceof Error ? e.message : tl(M.naoCancelou) });
    }
  }, [selected, tl]);

  const auto = acc?.automation;
  const autoRegion = allRegions ? "all" : area;
  const autoInUse = Boolean(auto?.autoBestHunt && (auto.autoBestHuntPriority || "xp") === order && (auto.autoBestHuntRegion || "all") === autoRegion);
  const useAuto = useCallback(
    async (o: HuntOrder, reg: string) => {
      if (!selected) throw new Error(tl(M.escolhaConta));
      const r = reg || "all";
      const sim = await computeBestHuntSlug(selected, o, r).catch(() => null);
      await actions.setAutomation(selected, {
        autoBestHunt: true,
        autoBestHuntPriority: o,
        autoBestHuntRegion: r,
        ...(sim?.slug ? { autoBestHuntSlug: sim.slug } : {}),
      });
      return sim?.nome
        ? tl(M.autoVai, { nick: acc?.nick ?? tl(M.aConta), area: sim.nome })
        : tl(M.auto, { nick: acc?.nick ?? tl(M.aConta) });
    },
    [selected, acc?.nick, tl],
  );

  const toggleType = (t: string) => setTypes((s) => (s.includes(t) ? s.filter((x) => x !== t) : [...s, t]));
  const hasStatus = Boolean(pendingSlug || (status && status.state !== "queued"));

  if (!ids.length) return <p className="card p-10 text-center text-mute">{tl(M.conectando)}</p>;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Conta que vai caçar */}
      <div className="card flex flex-wrap items-center gap-2 px-3 py-2.5 sm:px-4" role="radiogroup" aria-label={tl(M.contaCacar)}>
        <span className="label mr-1">{tl(M.conta)}</span>
        {ids.map((id) => {
          const a = accounts[id];
          const on = id === selected;
          const isOnline = a?.status === "online";
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={on}
              className="btn !py-1.5 text-xs sm:text-sm"
              data-active={on}
              onClick={() => {
                setPicked(id);
                setSimOptions({});
                setStatus(null);
                setTierMsg(null);
                setFocus(null);
                setMobileSheetOpen(false);
              }}
            >
              <span className={`size-2 rounded-full ${isOnline ? (on ? "bg-void" : "bg-success") : "bg-mute"}`} aria-hidden />
              <span>{a?.nick ?? id}</span>
              {!isOnline && <span className="text-[10px] opacity-75">{tl(M.offlineTag)}</span>}
            </button>
          );
        })}
        {acc && (
          <span className="ml-auto text-xs text-mute sm:text-sm">
            {acc.location && !acc.location.inHunt ? (
              tl(M.localAtual, { label: acc.location.label, center: !!acc.location.inCenter })
            ) : (
              tl(M.cacandoEm, { nome: acc.huntName ?? cat?.hunts.find((h) => h.slug === currentSlug)?.nome ?? "—" })
            )}
          </span>
        )}
      </div>

      {!online && acc && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning" role="status">
          {tl(M.naoOnline, { nick: acc.nick })}
        </p>
      )}

      {/* Regiões: filtro único da tela (Melhor hunt, Auto-Hunt e lista de áreas) */}
      <div>
        <div className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-1" role="tablist" aria-label={tl(M.regiao)}>
          <button
            type="button"
            role="tab"
            aria-selected={allRegions}
            aria-label={tl(M.todasRegioes)}
            className="btn shrink-0 flex-col !gap-0 !py-1.5"
            data-active={allRegions}
            onClick={() => setArea("all")}
          >
            <span>{tl(M.todas)}</span>
            <span className="text-[10px] font-semibold opacity-70">{tl(M.asRegioes)}</span>
          </button>
          {REGIONS.map((r) => (
            <button
              key={r.id}
              type="button"
              role="tab"
              aria-selected={area === r.id}
              className="btn shrink-0 flex-col !gap-0 !py-1.5"
              data-active={area === r.id}
              onClick={() => setArea(r.id)}
            >
              <span className="flex items-center gap-1">
                {r.nivel > level && <Lock className="size-3 opacity-70" aria-hidden />}
                {r.label}
              </span>
              <span className="tnum text-[10px] font-semibold opacity-70">{tl(M.nv, { n: fmtInt(r.nivel) })}</span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <BestHuntCard
          nick={acc?.nick ?? ""}
          order={order}
          onOrder={setOrder}
          simOptions={simOptions}
          onSimOptions={patchSimOptions}
          best={best.data}
          loading={best.loading}
          error={best.error}
          onRetry={best.reload}
          online={online}
          level={level}
          hunts={cat?.hunts ?? []}
          creatures={creatures}
          currentSlug={currentSlug}
          pendingSlug={pendingSlug}
          focusSlug={focused?.slug ?? null}
          busy={status?.state === "sending"}
          canHunt={online}
          onFocus={setFocus}
          onInspect={inspectHunt}
          onHunt={hunt}
          region={allRegions ? "" : area}
          regionLabel={regionLabel}
          onlyOpen={onlyOpen}
          autoInUse={autoInUse}
          onUseAuto={useAuto}
        />
      </div>

      {!allRegions && region.id === "outland" && cat?.outland && (
        <div>
          <OutlandTiers
            tiers={cat.outland.tiers}
            current={acc?.map?.outland?.tier ?? cat.outland.tier}
            level={level}
            canChange={online}
            busy={tierBusy}
            onPick={(t) => void pickTier(t)}
          />
          {tierMsg && (
            <p className={`mt-1.5 text-sm ${tierMsg.ok ? "text-success" : "text-brand"}`} role="status">
              {tierMsg.text}
            </p>
          )}
        </div>
      )}

      {/* Filtros */}
      <div>
        <div className="space-y-2">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="relative block sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden />
              <input className="field w-full !pl-9" type="search" placeholder={tl(M.buscarPh)} value={query} onChange={(e) => setQuery(e.target.value)} aria-label={tl(M.buscar)} />
            </label>
            <div className="flex gap-2 [&>button]:flex-1 sm:[&>button]:flex-none">
              <button type="button" className="btn" data-active={types.length > 0} aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}>
                {tl(M.tipo)}{types.length ? `: ${types.length}` : ""}
                <ChevronDown className={`size-4 transition-transform duration-200 ${filtersOpen ? "rotate-180" : ""}`} aria-hidden />
              </button>
              <button type="button" className="btn" data-active={onlyOpen} aria-pressed={onlyOpen} onClick={() => setOnlyOpen((v) => !v)} title={tl(M.soLiberadasTitle)}>
                {tl(M.soLiberadas)}
              </button>
            </div>
            <span className="text-xs text-mute sm:ml-auto" aria-live="polite">
              {tl(M.areasEm, { n: fmtInt(list.length), r: regionLabel })}
            </span>
          </div>
          <AnimatePresence initial={false}>
            {filtersOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22, ease: EASE }}
                className="overflow-hidden"
              >
                <div className="tile space-y-2.5 p-3">
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={tl(M.tipos)}>
                    {TYPES.map((t) => {
                      const on = types.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={on}
                          onClick={() => toggleType(t)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize text-white transition-opacity duration-150 ${on ? "" : "opacity-40 hover:opacity-75"}`}
                          style={{ background: TYPE_COLOR[t] }}
                        >
                          {tl(TYPE_NAME[t]!)}
                        </button>
                      );
                    })}
                    {types.length > 0 && (
                      <button type="button" className="btn !px-2 !py-1 text-xs" onClick={() => setTypes([])}>
                        {tl(M.limpar)}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={tl(M.comoUsar)}>
                    {MODES.map((m) => (
                      <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} title={tl(m.hint)} className="btn" data-active={mode === m.id} onClick={() => setMode(m.id)}>
                        {tl(m.label)}
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div aria-live="polite" className={hasStatus ? "space-y-1.5" : "!mt-0 h-0 overflow-hidden"}>
        <AnimatePresence initial={false}>
          {pendingSlug && (
            <motion.div
              key="queue"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand">
                <Timer className="size-4 shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  {tl(M.emCombate, { nick: acc?.nick ?? tl(M.aConta), area: pendingName || pendingSlug })}
                  {acc && acc.combatLockMs ? tl(M.faltam, { s: secs(acc.combatLockMs) }) : null}.
                </span>
                <button type="button" className="btn !py-1" onClick={() => void cancelQueue()}>
                  <X className="size-4" aria-hidden /> {tl(M.cancelar)}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <AnimatePresence mode="wait">
          {status && status.state !== "queued" && (
            <motion.p
              key={status.state + status.slug}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`flex items-center gap-2 text-sm ${status.state === "ok" ? "text-success" : status.state === "sending" ? "text-mute" : status.state === "ignored" ? "text-brand" : "text-danger"}`}
            >
              {status.state === "sending" && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {status.state === "sending" ? tl(M.enviando) : status.text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {error && !cat?.hunts.length && <p className="card p-6 text-center text-danger">{tl(M.naoCarregou, { e: error })}</p>}
      {!cat && !error && <p className="card p-10 text-center text-mute">{tl(M.carregandoMapa)}</p>}
      {cat && cat.hunts.length === 0 && <p className="card p-10 text-center text-mute">{tl(M.semAreas)}</p>}

      {cat && cat.hunts.length > 0 && (
        <div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
            <ul key={area} className="min-w-0 space-y-1.5 lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto lg:pr-1">
              {list.length === 0 && (
                <li className="card p-8 text-center text-sm text-mute">
                  {query || types.length || onlyOpen ? tl(M.nenhumaArea) : tl(M.regiaoSemAreas, { r: regionLabel })}
                </li>
              )}
              {list.map((h) => (
                <li key={h.slug}>
                  <HuntRow
                    h={h}
                    creatures={creatures}
                    level={level}
                    current={h.slug === currentSlug}
                    queued={h.slug === pendingSlug}
                    focused={h.slug === focused?.slug}
                    canHunt={online}
                    busy={status?.state === "sending"}
                    rank={rankBySlug.get(h.slug)}
                    onFocus={setFocus}
                    onInspect={inspectHunt}
                    onHunt={hunt}
                  />
                </li>
              ))}
            </ul>
            <aside className="card hidden p-3 lg:sticky lg:top-16 lg:block lg:max-h-[calc(100vh-22rem)] lg:overflow-y-auto" aria-label={tl(M.analise)}>
              <h2 className="section-title mb-2 !text-base">{tl(M.analise)}</h2>
              <Analyser hunt={focused} creatures={creatures} />
            </aside>
          </div>
        </div>
      )}

      {mobileSheetOpen &&
        focused &&
        createPortal(
          <AnimatePresence>
            <motion.div
              key="mobile-analysis"
              className="fixed inset-0 z-50 flex items-end bg-black/65 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSheetOpen(false)}
              role="presentation"
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label={tl(M.analise)}
                initial={{ y: "100%" }}
                animate={{ y: 0 }}
                exit={{ y: "100%" }}
                transition={{ duration: 0.25, ease: EASE }}
                onClick={(e) => e.stopPropagation()}
                className="dialog flex max-h-[82dvh] w-full flex-col overflow-hidden rounded-b-none p-0"
              >
                <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line-strong" aria-hidden />
                <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
                  <h2 className="section-title !text-base">{tl(M.analise)}</h2>
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label={tl(M.fecharAnalise)}
                    className="inline-flex size-8 items-center justify-center rounded-full text-mute hover:bg-raised hover:text-fg"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </header>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <Analyser hunt={focused} creatures={creatures} />
                </div>
                <footer className="flex items-center justify-between gap-2 border-t border-line bg-void/60 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                  {focused.slug === currentSlug ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                      <Check className="size-4" aria-hidden /> {tl(M.cacando)}
                    </span>
                  ) : focused.slug === pendingSlug ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand">
                      <Timer className="size-4" aria-hidden /> {tl(M.naFila)}
                    </span>
                  ) : focused.nivel > level ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-mute">
                      <Lock className="size-4" aria-hidden /> {tl(M.trancadaNv, { n: fmtInt(focused.nivel) })}
                    </span>
                  ) : !online ? (
                    <span className="text-xs text-mute">{tl(M.precisaOnline)}</span>
                  ) : (
                    <span className="text-xs text-mute">{focused.nome}</span>
                  )}
                  {focused.slug !== currentSlug && focused.slug !== pendingSlug && focused.nivel <= level && (
                    <button
                      type="button"
                      className="btn shrink-0"
                      data-active="true"
                      disabled={!online || status?.state === "sending"}
                      onClick={() => {
                        void hunt(focused);
                        setMobileSheetOpen(false);
                      }}
                    >
                      <Crosshair className="size-4" aria-hidden /> {tl(M.cacarAqui)}
                    </button>
                  )}
                </footer>
              </motion.div>
            </motion.div>
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}
