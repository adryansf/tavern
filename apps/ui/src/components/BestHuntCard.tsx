import { ArrowRight, Bot, Check, ChevronDown, Loader2, Shield, SlidersHorizontal, WifiOff } from "lucide-react";
import { useMemo, useState } from "react";
import { HuntRow, type HuntCalc } from "@/components/HuntRow";
import { Shimmer } from "@/components/Loading";
import { PokemonSprite } from "@/components/Sprites";
import type { Creature, Hunt } from "@/lib/actions";
import {
  type BestHunts,
  type HuntLine,
  type HuntOrder,
  type HuntSafety,
  type HuntSimOptions,
  fmtTimeUntil,
  lineMetric,
  rankLines,
} from "@/lib/huntAdvisor";
import { msgs, tr, useT, type StrMsg } from "@/lib/i18n";
import { usePref, usePrefBool } from "@/lib/prefs";
import { TYPE_NAME } from "@/lib/typeChart";
import { fmtDec, fmtInt, fmtShort } from "@/lib/utils";

const m = msgs({
  ordXp: { pt: "XP/h (Pk)", en: "XP/h (Pk)", es: "XP/h (Pk)" },
  ordXpTrein: { pt: "XP/h (Trein.)", en: "XP/h (Trainer)", es: "XP/h (Entren.)" },
  ordOuro: { pt: "Gold/h", en: "Gold/h", es: "Oro/h" },
  ordShiny: { pt: "Shiny/h", en: "Shiny/h", es: "Shiny/h" },
  ordFrag: { pt: "Fragmento/h", en: "Fragment/h", es: "Fragmento/h" },
  unXp: { pt: "XP/h", en: "XP/h", es: "XP/h" },
  unOuro: { pt: "Gold/h", en: "gold/h", es: "oro/h" },
  unShiny: { pt: "p/ Shiny", en: "to Shiny", es: "p/ Shiny" },
  unFrag: { pt: "p/ Frag.", en: "to Frag.", es: "p/ Frag." },
  segAll: { pt: "Qualquer risco", en: "Any risk", es: "Cualquier riesgo" },
  segAllT: { pt: "Mostra todas as hunts viáveis, incluindo as com risco de morte", en: "Shows all viable hunts, including those with risk of fainting", es: "Muestra todas las hunts viables, incluidas las que tienen riesgo de desmayo" },
  segNoDeath: { pt: "Sem mortes", en: "No faints", es: "Sin desmayos" },
  segNoDeathT: { pt: "Oculta hunts onde o Pokémon pode levar 1-hit ou morrer com frequência", en: "Hides hunts where the Pokémon can be one-shot or faint often", es: "Oculta las hunts donde el Pokémon puede recibir 1-hit o desmayarse con frecuencia" },
  segSafe: { pt: "Ultra-seguras (<50% HP)", en: "Ultra-safe (<50% HP)", es: "Ultraseguras (<50% HP)" },
  segSafeT: { pt: "Só hunts onde o pior golpe do selvagem tira menos de 50% do HP", en: "Only hunts where the wild Pokémon's worst hit takes less than 50% HP", es: "Solo hunts donde el peor golpe del salvaje quita menos del 50% del HP" },
  abatesH: { pt: "{n} abates/h", en: "{n} kills/h", es: "{n} bajas/h" },
  ateShiny: { pt: "até Shiny", en: "to Shiny", es: "hasta Shiny" },
  capH: { pt: "{n} cap/h · XP {xp}/h", en: "{n} catches/h · XP {xp}/h", es: "{n} cap/h · XP {xp}/h" },
  ateFrag: { pt: "até Frag.", en: "to Frag.", es: "hasta Frag." },
  ovo: { pt: "Ovo: {ovo} · XP {xp}/h", en: "Egg: {ovo} · XP {xp}/h", es: "Huevo: {ovo} · XP {xp}/h" },
  xpH: { pt: "XP {n}/h", en: "XP {n}/h", es: "XP {n}/h" },
  xpTreinH: { pt: "XP trein./h", en: "trainer XP/h", es: "XP entren./h" },
  ouroH: { pt: "Gold {n}/h", en: "Gold {n}/h", es: "Oro {n}/h" },
  xpPkH: { pt: "XP pk/h", en: "XP pk/h", es: "XP pk/h" },
  mataEm: { pt: "mata em {s}", en: "kills in {s}", es: "derrota en {s}" },
  titulo: { pt: "Melhor hunt para {nome}", en: "Best hunt for {nome}", es: "Mejor hunt para {nome}" },
  tituloOffline: { pt: "Melhor hunt indisponível", en: "Best hunt unavailable", es: "Mejor hunt no disponible" },
  contaOfflineSub: { pt: "{nick} está offline", en: "{nick} is offline", es: "{nick} está offline" },
  recolherMelhor: { pt: "Recolher Melhor hunt", en: "Collapse Best hunt", es: "Contraer Mejor hunt" },
  expandirMelhor: { pt: "Expandir Melhor hunt", en: "Expand Best hunt", es: "Expandir Mejor hunt" },
  oEquipado: { pt: "o Pokémon equipado", en: "the equipped Pokémon", es: "el Pokémon equipado" },
  nvConta: { pt: "Nv {n} · conta {nick}", en: "Lv {n} · account {nick}", es: "Nv {n} · cuenta {nick}" },
  conta: { pt: "Conta {nick}", en: "Account {nick}", es: "Cuenta {nick}" },
  dia: { pt: "Dia {tipo}", en: "Day {tipo}", es: "Día {tipo}" },
  priorizar: { pt: "Priorizar por", en: "Prioritize by", es: "Priorizar por" },
  simTitle: {
    pt: "Configurar parâmetros do simulador (poção, AoE, tipo do dia, bola, hunts trancadas)",
    en: "Set simulator parameters (potion, AoE, type of the day, ball, locked hunts)",
    es: "Configurar parámetros del simulador (poción, AoE, tipo del día, ball, hunts bloqueadas)",
  },
  simulador: { pt: "Simulador", en: "Simulator", es: "Simulador" },
  risco: { pt: "Risco", en: "Risk", es: "Riesgo" },
  bola: { pt: "Pokébola:", en: "Poké Ball:", es: "Poké Ball:" },
  autoCom: {
    pt: (v: { ord: string; reg: string }) => <>Auto-Hunt com <b className="text-fg">{v.ord}</b> · <b className="text-fg">{v.reg}</b></>,
    en: (v: { ord: string; reg: string }) => <>Auto-Hunt with <b className="text-fg">{v.ord}</b> · <b className="text-fg">{v.reg}</b></>,
    es: (v: { ord: string; reg: string }) => <>Auto-Hunt con <b className="text-fg">{v.ord}</b> · <b className="text-fg">{v.reg}</b></>,
  },
  autoEvita: {
    pt: " (o Auto-Hunt evita hunts com risco de morte quando há opção)",
    en: " (Auto-Hunt avoids hunts with risk of fainting when there's a choice)",
    es: " (el Auto-Hunt evita hunts con riesgo de desmayo cuando hay opción)",
  },
  emUso: { pt: "Em uso no Auto-Hunt", en: "In use by Auto-Hunt", es: "En uso en el Auto-Hunt" },
  usarTitle: {
    pt: "Coloca a conta em hunt Automática com esta prioridade e região (desliga a hunt fixa)",
    en: "Puts the account on Automatic hunt with this priority and region (turns off the fixed hunt)",
    es: "Pone la cuenta en hunt Automática con esta prioridad y región (desactiva la hunt fija)",
  },
  erroAuto: { pt: "Não foi possível ligar o Auto-Hunt.", en: "Couldn't turn on Auto-Hunt.", es: "No se pudo activar el Auto-Hunt." },
  usar: { pt: "Usar no Auto-Hunt", en: "Use in Auto-Hunt", es: "Usar en el Auto-Hunt" },
  pocaoTitle: { pt: "Simular considerando uso de poção automática", en: "Simulate with automatic potion use", es: "Simular considerando el uso de poción automática" },
  pocao: { pt: "Com poção automática", en: "With auto potion", es: "Con poción automática" },
  aoeTitle: { pt: "Disco de AoE (estimativa ≈): acerta múltiplos alvos no 11×11", en: "AoE disc (≈ estimate): hits multiple targets in the 11×11", es: "Disco de AoE (estimación ≈): golpea varios objetivos en el 11×11" },
  aoe: { pt: "Simular com AoE (≈)", en: "Simulate with AoE (≈)", es: "Simular con AoE (≈)" },
  diaLabel: { pt: "Dia:", en: "Day:", es: "Día:" },
  nenhum: { pt: "Nenhum", en: "None", es: "Ninguno" },
  shieldTitle: { pt: "Shield do Novato (selvagens do tipo do dia não ganham 2×)", en: "Rookie Shield (wild Pokémon of the day's type don't get 2×)", es: "Shield del Novato (los salvajes del tipo del día no obtienen 2×)" },
  conecte: {
    pt: "Conecte {nick} para calcular a melhor hunt do Pokémon equipado.",
    en: "Connect {nick} to calculate the best hunt for the equipped Pokémon.",
    es: "Conecta {nick} para calcular la mejor hunt del Pokémon equipado.",
  },
  tentar: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
  calculando: { pt: "Calculando as hunts no motor do PokéIdle Guide…", en: "Calculating hunts with the PokéIdle Guide engine…", es: "Calculando las hunts con el motor de PokéIdle Guide…" },
  nenhumaFiltro: {
    pt: "Nenhuma hunt encontrada com esse filtro de segurança. Tente mudar o risco para",
    en: "No hunts found with this safety filter. Try changing the risk to",
    es: "No se encontró ninguna hunt con ese filtro de seguridad. Prueba a cambiar el riesgo a",
  },
  nenhumaRegiao: {
    pt: "Nenhuma hunt viável em {reg} com esses filtros. Escolha outra região abaixo.",
    en: "No viable hunts in {reg} with these filters. Pick another region below.",
    es: "Ninguna hunt viable en {reg} con esos filtros. Elige otra región abajo.",
  },
  riscoAlto: { pt: "⚠ Hunt atual ({nome}) tem risco alto!", en: "⚠ Current hunt ({nome}) is high risk!", es: "⚠ ¡La hunt actual ({nome}) tiene riesgo alto!" },
  recomendado: {
    pt: (v: { nome: string; val: string; un: string }) => <>Recomendado trocar para{" "}<b className="text-fg">{v.nome}</b> ({v.val} {v.un})</>,
    en: (v: { nome: string; val: string; un: string }) => <>Recommended to switch to{" "}<b className="text-fg">{v.nome}</b> ({v.val} {v.un})</>,
    es: (v: { nome: string; val: string; un: string }) => <>Se recomienda cambiar a{" "}<b className="text-fg">{v.nome}</b> ({v.val} {v.un})</>,
  },
  jaCaca: { pt: "Você já caça numa das melhores hunts", en: "You're already hunting in one of the best hunts", es: "Ya cazas en una de las mejores hunts" },
  hojeEm: {
    pt: (v: { nome: string; val: string; un: string }) => <>Hoje em <b className="text-fg">{v.nome}</b>:{" "}<b className="tnum text-fg">{v.val}</b> {v.un}</>,
    en: (v: { nome: string; val: string; un: string }) => <>Now in <b className="text-fg">{v.nome}</b>:{" "}<b className="tnum text-fg">{v.val}</b> {v.un}</>,
    es: (v: { nome: string; val: string; un: string }) => <>Hoy en <b className="text-fg">{v.nome}</b>:{" "}<b className="tnum text-fg">{v.val}</b> {v.un}</>,
  },
  rende: {
    pt: (v: { nome: string; pct: string }) => <>em <b className="text-fg">{v.nome}</b> rende{" "}<b className="tnum text-success">+{v.pct}%</b></>,
    en: (v: { nome: string; pct: string }) => <><b className="text-fg">{v.nome}</b> yields{" "}<b className="tnum text-success">+{v.pct}%</b></>,
    es: (v: { nome: string; pct: string }) => <>en <b className="text-fg">{v.nome}</b> rinde{" "}<b className="tnum text-success">+{v.pct}%</b></>,
  },
  menos: { pt: "Mostrar menos", en: "Show less", es: "Mostrar menos" },
  mais: { pt: "Mostrar mais {n} (de {total})", en: "Show {n} more (of {total})", es: "Mostrar {n} más (de {total})" },
  recalculando: { pt: "Recalculando", en: "Recalculating", es: "Recalculando" },
  motorDo: { pt: "Motor do", en: "Engine by", es: "Motor de" },
  jogoVersao: { pt: " (jogo {v})", en: " (game {v})", es: " (juego {v})" },
  semBonus: { pt: " · sem bônus de VIP ou boosts", en: " · no VIP bonus or boosts", es: " · sin bonus de VIP ni boosts" },
});

const ORDERS: { id: HuntOrder; label: StrMsg; unit: StrMsg }[] = [
  { id: "xp", label: m.ordXp, unit: m.unXp },
  { id: "xpTreinador", label: m.ordXpTrein, unit: m.unXp },
  { id: "ouro", label: m.ordOuro, unit: m.unOuro },
  { id: "shiny", label: m.ordShiny, unit: m.unShiny },
  { id: "fragmento", label: m.ordFrag, unit: m.unFrag },
];

const SAFETY_OPTS: { id: HuntSafety; label: StrMsg; title: StrMsg }[] = [
  { id: "all", label: m.segAll, title: m.segAllT },
  { id: "no_death", label: m.segNoDeath, title: m.segNoDeathT },
  { id: "safe50", label: m.segSafe, title: m.segSafeT },
];

const SEASONAL_TYPES = [
  "NORMAL", "FIRE", "WATER", "GRASS", "ELECTRIC", "ICE", "FIGHTING", "POISON", "GROUND",
  "FLYING", "PSYCHIC", "BUG", "ROCK", "GHOST", "DRAGON", "DARK", "STEEL", "FAIRY",
];

const SHOWN = 5;
const MAX = 15;
const HUB = "https://pokeidleguide.io/#hunt";

const per = (n: number) => fmtShort(Math.round(n));
const fmtSec = (s?: number | null) => (s != null && Number.isFinite(s) ? `${fmtDec(s, 1)}s` : null);
const fmtChipVal = (l: HuntLine, o: HuntOrder) =>
  o === "shiny" || o === "fragmento" ? fmtTimeUntil(lineMetric(l, o)) : per(lineMetric(l, o));

function calcOf(l: HuntLine, rank: number, order: HuntOrder, porOvo: number): HuntCalc {
  const approx = l.ritmo && l.ritmo !== "jogo" ? "≈" : "";
  const killsTxt = tr(m.abatesH, { n: `${approx}${fmtInt(Math.round(l.kph))}` });
  const ttkTxt = fmtSec(l.ttk);
  const moveTxt = l.melhorGolpe
    ? `${l.melhorGolpe.nome}${l.efetividade && l.efetividade !== 1 ? ` ×${fmtDec(l.efetividade, 1)}` : ""}`
    : null;

  let main: string;
  let unit: string;
  let extra: string;

  if (order === "shiny") {
    main = fmtTimeUntil(l.shinyH ?? 0);
    unit = tr(m.ateShiny);
    extra = tr(m.capH, { n: fmtDec(l.capturasH ?? 0, 1), xp: per(l.xpPokemonH) });
  } else if (order === "fragmento") {
    main = fmtTimeUntil(l.fragmentoH ?? 0);
    unit = tr(m.ateFrag);
    const ovo = fmtTimeUntil((l.fragmentoH ?? 0) / Math.max(1, porOvo));
    extra = tr(m.ovo, { ovo, xp: per(l.xpPokemonH) });
  } else if (order === "ouro") {
    main = per(l.ouroH);
    unit = tr(m.unOuro);
    extra = tr(m.xpH, { n: per(l.xpPokemonH) });
  } else if (order === "xpTreinador") {
    main = per(l.xpTreinadorH);
    unit = tr(m.xpTreinH);
    extra = tr(m.ouroH, { n: per(l.ouroH) });
  } else {
    main = per(l.xpPokemonH);
    unit = tr(m.xpPkH);
    extra = tr(m.ouroH, { n: per(l.ouroH) });
  }

  const subParts = [killsTxt, ttkTxt ? tr(m.mataEm, { s: ttkTxt }) : null, moveTxt, extra].filter(Boolean);
  return {
    rank,
    main,
    unit,
    sub: subParts.join(" · "),
    risk: l.umHit ? "one" : l.mortesH,
    hitPct: l.hitPct,
  };
}

/**
 * Melhor hunt para o Pokémon equipado agora (motor completo do PokéIdle Guide), com prioridades e filtros.
 * Região e "só liberadas" vêm do MapaView (um filtro só na tela); "Usar no Auto-Hunt" aplica a prioridade/região na conta.
 */
export function BestHuntCard({
  nick, order, onOrder, simOptions, onSimOptions, best, loading, error, onRetry, online, level, hunts, creatures,
  currentSlug, pendingSlug, focusSlug, busy, canHunt, onFocus, onInspect, onHunt,
  region, regionLabel, onlyOpen, autoInUse, onUseAuto,
}: {
  nick: string;
  order: HuntOrder;
  onOrder: (o: HuntOrder) => void;
  simOptions: HuntSimOptions;
  onSimOptions: (patch: Partial<HuntSimOptions>) => void;
  best: BestHunts | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  online: boolean;
  level: number;
  hunts: Hunt[];
  creatures: Record<string, Creature> | null;
  currentSlug: string | null;
  pendingSlug: string | null;
  focusSlug: string | null;
  busy: boolean;
  canHunt: boolean;
  onFocus: (slug: string) => void;
  onInspect?: (slug: string) => void;
  onHunt: (h: Hunt) => void;
  /** Id da região escolhida no Mapa ("" = todas). */
  region: string;
  regionLabel: string;
  onlyOpen: boolean;
  /** A conta já está no Auto-Hunt com esta prioridade e região. */
  autoInUse: boolean;
  onUseAuto: (order: HuntOrder, region: string) => Promise<string>;
}) {
  const t = useT();
  const [open, setOpen] = usePrefBool("mapa.melhorHuntAberta", true);
  const [more, setMore] = useState(false);
  const [safety, setSafety] = usePref<HuntSafety>("mapa.seguranca", ["all", "no_death", "safe50"], "no_death");
  const [optsOpen, setOptsOpen] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoMsg, setAutoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const bySlug = useMemo(() => new Map(hunts.map((h) => [h.slug, h])), [hunts]);
  const sheet = best?.sheet;
  const fragMin = best?.fragmento?.nivelMin ?? 5000;
  const fragUnlocked = level >= fragMin || !onlyOpen;
  const activeOrder: HuntOrder = order === "fragmento" && !fragUnlocked ? "xp" : order;

  const allRanked = useMemo(
    () => rankLines(best?.lines, activeOrder, { safety, onlyOpen }).filter((l) => bySlug.has(l.slug)),
    [best, activeOrder, safety, onlyOpen, bySlug],
  );
  const ranked = useMemo(() => (region ? allRanked.filter((l) => l.regiao === region) : allRanked), [allRanked, region]);
  const shown = ranked.slice(0, more ? MAX : SHOWN);
  const cur = best?.lines.find((l) => l.slug === currentSlug);
  const top = ranked[0];
  const curMetric = cur ? lineMetric(cur, activeOrder) : 0;
  const gain = top && curMetric > 0 && top.slug !== cur?.slug ? lineMetric(top, activeOrder) / curMetric - 1 : 0;
  const orderInfo = ORDERS.find((o) => o.id === activeOrder) ?? ORDERS[0];

  const effectiveDia = simOptions.tipoDoDia !== undefined ? simOptions.tipoDoDia : (sheet?.tipoDoDia ?? "");
  const effectiveEscudo = simOptions.escudo !== undefined ? simOptions.escudo : Boolean(sheet?.escudo);
  const effectivePocao = simOptions.comPocao !== undefined ? simOptions.comPocao : (sheet?.comPocao ?? true);
  const effectiveAoe = simOptions.aoe !== undefined ? simOptions.aoe : Boolean(sheet?.tmAoe);
  const effectiveBola = simOptions.bola ?? sheet?.ballId ?? best?.captura?.bola?.id ?? null;

  return (
    <section className="card space-y-3 p-3 sm:p-4" aria-labelledby="best-hunt">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="order-1 flex size-12 shrink-0 items-center justify-center rounded-full bg-tile">
          {!online ? (
            <WifiOff className="size-5 text-mute" aria-hidden />
          ) : sheet ? (
            <PokemonSprite looktype={sheet.looktype} size={40} />
          ) : (
            <Loader2 className="size-5 animate-spin text-mute motion-reduce:animate-none" aria-hidden />
          )}
        </span>
        <div className="order-1 min-w-0 flex-1">
          <h2 id="best-hunt" className="section-title leading-tight">
            {online ? t(m.titulo, { nome: sheet ? sheet.nome : t(m.oEquipado) }) : t(m.tituloOffline)}
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
            {!online ? (
              <span>{t(m.contaOfflineSub, { nick })}</span>
            ) : (
              <>
                <span>{sheet ? t(m.nvConta, { n: fmtInt(sheet.level), nick }) : t(m.conta, { nick })}</span>
                {effectiveDia && (
                  <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-medium text-brand">
                    {t(m.dia, { tipo: effectiveDia })}{effectiveEscudo ? " (Shield)" : ""}
                  </span>
                )}
                {effectiveAoe && (
                  <span className="rounded-full bg-tile px-2 py-0.5 text-xs font-medium text-fg">
                    AoE
                  </span>
                )}
                {!open && top && (
                  <span className="tnum rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand">
                    #1 {top.nome} · {fmtChipVal(top, activeOrder)} {t(orderInfo.unit)}
                  </span>
                )}
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          className="btn order-2 shrink-0 px-2 py-1 text-xs sm:order-3"
          aria-expanded={open}
          aria-label={open ? t(m.recolherMelhor) : t(m.expandirMelhor)}
          title={open ? t(m.recolherMelhor) : t(m.expandirMelhor)}
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDown className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>

        {online && open && (
          <div className="order-3 flex w-full flex-wrap items-center gap-1 sm:order-2 sm:w-auto" role="group" aria-label={t(m.priorizar)}>
            {ORDERS.filter((o) => o.id !== "fragmento" || fragUnlocked).map((o) => (
              <button
                key={o.id}
                type="button"
                className="btn flex-1 px-2.5 py-1 text-xs sm:flex-none"
                data-active={activeOrder === o.id}
                aria-pressed={activeOrder === o.id}
                onClick={() => onOrder(o.id)}
              >
                {t(o.label)}
              </button>
            ))}
            <button
              type="button"
              className="btn px-2 py-1 text-xs"
              data-active={optsOpen}
              aria-expanded={optsOpen}
              title={t(m.simTitle)}
              onClick={() => setOptsOpen((v) => !v)}
            >
              <SlidersHorizontal className="size-3.5" aria-hidden />
              <span className="hidden sm:inline">{t(m.simulador)}</span>
            </button>
          </div>
        )}
      </header>

      {open && (
        <>
          {online && (
            <>
              {/* Barra de filtros de segurança + controles avançados do simulador */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-0.5 inline-flex items-center gap-1 text-xs text-mute">
                  <Shield className="size-3.5 text-success" aria-hidden /> {t(m.risco)}
                </span>
                {SAFETY_OPTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={t(s.title)}
                    onClick={() => setSafety(s.id)}
                    className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                      safety === s.id
                        ? "bg-brand/10 text-brand"
                        : "bg-tile text-mute hover:bg-raised hover:text-fg"
                    }`}
                  >
                    {t(s.label)}
                  </button>
                ))}

                {activeOrder === "shiny" && (best?.bolas?.length ?? 0) > 0 && (
                  <label className="ml-auto inline-flex items-center gap-1.5 text-xs text-mute">
                    {t(m.bola)}
                    <select
                      className="field py-0.5 text-xs"
                      value={effectiveBola ?? ""}
                      onChange={(e) => onSimOptions({ bola: e.target.value ? Number(e.target.value) : null })}
                    >
                      {best!.bolas.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-well bg-tile px-3 py-2 text-xs">
                <span className="min-w-0 flex-1 text-mute">
                  {t(m.autoCom, { ord: t(orderInfo.label), reg: regionLabel })}
                  <span className="hidden sm:inline">{t(m.autoEvita)}</span>
                </span>
                {autoInUse ? (
                  <span className="inline-flex items-center gap-1 font-bold text-success">
                    <Check className="size-3.5" aria-hidden /> {t(m.emUso)}
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn px-2.5 py-1 text-xs"
                    disabled={autoBusy}
                    title={t(m.usarTitle)}
                    onClick={async () => {
                      setAutoBusy(true);
                      setAutoMsg(null);
                      try {
                        setAutoMsg({ ok: true, text: await onUseAuto(activeOrder, region) });
                      } catch (e) {
                        setAutoMsg({ ok: false, text: e instanceof Error ? e.message : t(m.erroAuto) });
                      } finally {
                        setAutoBusy(false);
                      }
                    }}
                  >
                    {autoBusy ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden /> : <Bot className="size-3.5 text-brand" aria-hidden />}
                    {t(m.usar)}
                  </button>
                )}
                {autoMsg && (
                  <p className={`w-full ${autoMsg.ok ? "text-success" : "text-danger"}`} role="status">
                    {autoMsg.text}
                  </p>
                )}
              </div>

              {optsOpen && (
                <div className="tile grid gap-2.5 p-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex cursor-pointer items-center gap-2 font-semibold" title={t(m.pocaoTitle)}>
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={effectivePocao}
                      onChange={(e) => onSimOptions({ comPocao: e.target.checked })}
                    />
                    {t(m.pocao)}
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 font-semibold" title={t(m.aoeTitle)}>
                    <input
                      type="checkbox"
                      className="size-4 accent-brand"
                      checked={effectiveAoe}
                      onChange={(e) => onSimOptions({ aoe: e.target.checked })}
                    />
                    {t(m.aoe)}
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 font-semibold">
                      <span className="text-mute">{t(m.diaLabel)}</span>
                      <select
                        className="field py-0.5 text-xs"
                        value={effectiveDia}
                        onChange={(e) => onSimOptions({ tipoDoDia: e.target.value })}
                      >
                        <option value="">{t(m.nenhum)}</option>
                        {SEASONAL_TYPES.map((ty) => (
                          <option key={ty} value={ty}>
                            {TYPE_NAME[ty] ? t(TYPE_NAME[ty]) : ty}
                          </option>
                        ))}
                      </select>
                    </label>
                    {effectiveDia && (
                      <label className="flex cursor-pointer items-center gap-1.5 font-semibold" title={t(m.shieldTitle)}>
                        <input
                          type="checkbox"
                          className="size-3.5 accent-brand"
                          checked={effectiveEscudo}
                          onChange={(e) => onSimOptions({ escudo: e.target.checked })}
                        />
                        Shield
                      </label>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {!online ? (
            <p className="tile px-3 py-3 text-sm text-mute">{t(m.conecte, { nick })}</p>
          ) : error && !best ? (
            <div className="tile flex flex-wrap items-center justify-between gap-2 px-3 py-3 text-sm">
              <p className="text-danger">{error}</p>
              <button type="button" className="btn" onClick={onRetry}>
                {t(m.tentar)}
              </button>
            </div>
          ) : !best ? (
            /* Reserva a altura das 5 linhas enquanto calcula para evitar salto brusco na tela. */
            <div className="space-y-2.5" aria-busy="true">
              <p className="tile flex items-center gap-2 px-3 py-2 text-sm text-mute" role="status">
                <Loader2 className="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden /> {t(m.calculando)}
              </p>
              <Shimmer className="h-8 w-full" />
              <div className="space-y-1.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className="tile flex items-center gap-3 px-3 py-2">
                    <Shimmer className="size-11 shrink-0 !rounded-full sm:size-12" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Shimmer className="h-4 w-40 max-w-[70%]" />
                      <Shimmer className="h-3.5 w-28" />
                      <Shimmer className="h-3 w-52 max-w-full" />
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <Shimmer className="h-8 w-16" />
                      <Shimmer className="h-8 w-20 !rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : allRanked.length === 0 ? (
            <p className="tile px-3 py-3 text-sm text-mute">
              {t(m.nenhumaFiltro)}{" "}
              <button type="button" className="font-bold text-brand underline" onClick={() => setSafety("all")}>
                {t(m.segAll)}
              </button>
              .
            </p>
          ) : (
            <>
              {ranked.length === 0 && (
                <p className="tile px-3 py-3 text-sm text-mute">{t(m.nenhumaRegiao, { reg: regionLabel })}</p>
              )}

              {cur && top && (
                <p
                  className={`tile px-3 py-2 text-xs leading-relaxed ${gain < 0.05 && !cur.umHit && cur.mortesH < 0.5 ? "bg-success/10 text-success" : "text-mute"}`}
                  aria-live="polite"
                >
                  {cur.umHit || cur.mortesH >= 0.5 ? (
                    <>
                      <b className="text-danger">{t(m.riscoAlto, { nome: cur.nome })}</b>{" "}
                      <ArrowRight className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
                      {t(m.recomendado, { nome: top.nome, val: fmtChipVal(top, activeOrder), un: t(orderInfo.unit) })}
                    </>
                  ) : gain < 0.05 ? (
                    <>
                      <Check className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />
                      <b>{t(m.jaCaca)}</b>
                    </>
                  ) : (
                    <>
                      {t(m.hojeEm, { nome: cur.nome, val: fmtChipVal(cur, activeOrder), un: t(orderInfo.unit) })}
                      <ArrowRight className="mx-1 inline size-3.5 align-[-2px]" aria-hidden />
                      {t(m.rende, { nome: top.nome, pct: fmtInt(Math.round(gain * 100)) })}
                    </>
                  )}
                </p>
              )}

              <div className="space-y-1.5">
                {shown.map((l, i) => {
                  const h = bySlug.get(l.slug)!;
                  return (
                    <HuntRow
                      key={l.slug}
                      h={h}
                      creatures={creatures}
                      level={level}
                      current={l.slug === currentSlug}
                      queued={l.slug === pendingSlug}
                      focused={l.slug === focusSlug}
                      canHunt={canHunt}
                      busy={busy}
                      primary={i === 0}
                      calc={calcOf(l, i + 1, activeOrder, best.fragmento.porOvo)}
                      onFocus={onFocus}
                      onInspect={onInspect}
                      onHunt={onHunt}
                    />
                  );
                })}
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                {ranked.length > SHOWN ? (
                  <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => setMore((v) => !v)}>
                    {more ? t(m.menos) : t(m.mais, { n: Math.min(MAX, ranked.length) - SHOWN, total: ranked.length })}
                  </button>
                ) : (
                  <span />
                )}
                <p className="text-[11px] leading-relaxed text-mute">
                  {loading && <Loader2 className="mr-1.5 inline size-3 animate-spin align-[-2px] motion-reduce:animate-none" aria-label={t(m.recalculando)} />}
                  {t(m.motorDo)}{" "}
                  <a className="underline hover:text-fg" href={HUB} target="_blank" rel="noopener noreferrer">
                    PokéIdle Guide
                  </a>
                  {best.versao ? t(m.jogoVersao, { v: best.versao }) : ""}{t(m.semBonus)}
                </p>
              </footer>
            </>
          )}
        </>
      )}
    </section>
  );
}
