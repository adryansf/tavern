import { motion } from "framer-motion";
import { useScrollLock } from "@/lib/scrollLock";
import { Check, Copy, Loader2, Swords, X } from "lucide-react";
import { Component, useEffect, useMemo, useState, type ReactNode } from "react";
import { TypeChip } from "@/components/HuntRow";
import { PokemonSprite } from "@/components/Sprites";
import { Tooltip } from "@/components/Tooltip";
import {
  rangeBadge,
  rangeText,
  teamApi,
  type CalcPayload,
  type EvolutionBrief,
  type PokemonSheetPayload,
  type SheetListing,
  type Species,
  type SpeciesPayload,
} from "@/lib/pvpTeam";
import { effectiveness, TYPES } from "@/lib/typeChart";
import { ivStatColor, percentilQualidade } from "@/lib/selos";
import { locale, msgs, tr, useT, type StrMsg } from "@/lib/i18n";
import { useEscape } from "@/lib/escape";
import { fmtDec, fmtInt, fmtShort } from "@/lib/utils";

const EASE = [0.22, 1, 0.36, 1] as const;
const VIOLET = "#b66bff";

const m = msgs({
  grafico: { pt: "Gráfico dos stats", en: "Stats chart", es: "Gráfico de stats" },
  ivSorteado: { pt: "IV sorteado na captura (1 a 32)", en: "IV rolled on catch (1 to 32)", es: "IV sorteado en la captura (1 a 32)" },
  naoEvolui: { pt: "Não evolui.", en: "Doesn't evolve.", es: "No evoluciona." },
  nv: { pt: "Nv {n}", en: "Lv {n}", es: "Nv {n}" },
  nvSeta: { pt: "Nv {n} →", en: "Lv {n} →", es: "Nv {n} →" },
  setaNv: { pt: "→ Nv {n}", en: "→ Lv {n}", es: "→ Nv {n}" },
  aVendaPor: { pt: "À venda por", en: "For sale by", es: "En venta por" },
  doJogador: { pt: "Do jogador", en: "From player", es: "Del jugador" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  gold: { pt: "Gold", en: "Gold", es: "Oro" },
  cada: { pt: " cada", en: " each", es: " cada uno" },
  alcance: {
    pt: (v: { r: string }) => <>Alcance no PVP: <b className="text-fg">{v.r}</b></>,
    en: (v: { r: string }) => <>PvP range: <b className="text-fg">{v.r}</b></>,
    es: (v: { r: string }) => <>Alcance en PvP: <b className="text-fg">{v.r}</b></>,
  },
  potencia: { pt: "Potência", en: "Potency", es: "Potencia" },
  qualidade: { pt: "Qualidade", en: "Quality", es: "Calidad" },
  ivSomado: { pt: "IV somado", en: "IV total", es: "IV sumado" },
  notaLabel: { pt: "Nota", en: "Score", es: "Nota" },
  poderPve: { pt: "Poder no PVE", en: "PvE power", es: "Poder en PvE" },
  ranking: { pt: "Ranking: Poder {n}", en: "Ranking: Power {n}", es: "Clasificación: Poder {n}" },
  hpCombate: { pt: "HP de combate", en: "Combat HP", es: "HP de combate" },
  poderPvp: { pt: "Poder no PVP", en: "PvP power", es: "Poder en PvP" },
  contaComoNv: { pt: "conta como Nv {n}", en: "counts as Lv {n}", es: "cuenta como Nv {n}" },
  statsAtuais: { pt: "Stats atuais", en: "Current stats", es: "Stats actuales" },
  ivExplica: {
    pt: "O IV ao lado de cada stat é sorteado na captura (1 a 32 por stat, soma até 192). Sp.Atk e Sp.Def só contam em golpes especiais.",
    en: "The IV next to each stat is rolled on catch (1 to 32 per stat, up to 192 total). Sp.Atk and Sp.Def only count for special moves.",
    es: "El IV junto a cada stat se sortea en la captura (1 a 32 por stat, suma hasta 192). Sp.Atk y Sp.Def solo cuentan en ataques especiales.",
  },
  statsBaseEspecie: { pt: "Stats-base da espécie", en: "Species base stats", es: "Stats base de la especie" },
  refinados: {
    pt: "Em verde, os stats refinados com pedras (+{n} no total).",
    en: "In green, stats refined with stones (+{n} total).",
    es: "En verde, los stats refinados con piedras (+{n} en total).",
  },
  evolucao: { pt: "Evolução", en: "Evolution", es: "Evolución" },
  experiencia: { pt: "Experiência", en: "Experience", es: "Experiencia" },
  xpAcumulado: { pt: "XP acumulado", en: "Total XP", es: "XP acumulada" },
  faltam: { pt: "Faltam", en: "Remaining", es: "Faltan" },
  identidade: { pt: "Identidade", en: "Identity", es: "Identidad" },
  capturadoEm: { pt: "Capturado em", en: "Caught on", es: "Capturado el" },
  capturadoPor: { pt: "Capturado por", en: "Caught by", es: "Capturado por" },
  especie: { pt: "Espécie", en: "Species", es: "Especie" },
  potenciaDeste: { pt: "A potência deste Pokémon", en: "This Pokémon's potency", es: "La potencia de este Pokémon" },
  eEste: { pt: "É este", en: "This one", es: "Es este" },
  potenciaExplica: {
    pt: "A potência é sorteada uma vez, na captura, e nunca muda. Cada nível acima de P1 multiplica todos os stats.",
    en: "Potency is rolled once, on catch, and never changes. Each level above P1 multiplies all stats.",
    es: "La potencia se sortea una vez, en la captura, y nunca cambia. Cada nivel por encima de P1 multiplica todos los stats.",
  },
  atinge: { pt: "Atinge o mercado", en: "Reaches the market", es: "Alcanza el mercado" },
  naoAtinge: { pt: "Ainda não atinge o mercado", en: "Doesn't reach the market yet", es: "Aún no alcanza el mercado" },
  mercadoReq: { pt: "(nota {n}+ ou shiny/P5/lendário)", en: "(score {n}+ or shiny/P5/legendary)", es: "(nota {n}+ o shiny/P5/legendario)" },
  notaExplica: {
    pt: (v: { nome: string }) => (
      <>
        A nota <b className="text-fg">N=</b> (0 a 10) mede o quão forte o Pokémon <b className="text-fg">nasceu</b>: IV, qualidade, potência e shiny juntos. Treinar não muda a nota, só o Poder do ranking.
        Ela compara só com outros <b className="text-fg">{v.nome}</b>, nunca entre espécies diferentes.
      </>
    ),
    en: (v: { nome: string }) => (
      <>
        The <b className="text-fg">N=</b> score (0 to 10) measures how strong the Pokémon <b className="text-fg">was born</b>: IV, quality, potency and shiny together. Training doesn't change the score, only the ranking Power.
        It only compares against other <b className="text-fg">{v.nome}</b>, never across different species.
      </>
    ),
    es: (v: { nome: string }) => (
      <>
        La nota <b className="text-fg">N=</b> (0 a 10) mide qué tan fuerte <b className="text-fg">nació</b> el Pokémon: IV, calidad, potencia y shiny juntos. Entrenar no cambia la nota, solo el Poder de la clasificación.
        Solo compara con otros <b className="text-fg">{v.nome}</b>, nunca entre especies diferentes.
      </>
    ),
  },
  lendarioMitico: { pt: "Lendário ou mítico", en: "Legendary or mythical", es: "Legendario o mítico" },
  lendarioExplica: {
    pt: "A nota de nascença não se aplica a Pokémon lendários e míticos: todos nascem com os stats multiplicados por ×{n}. Veja o desempenho em combate abaixo.",
    en: "The birth score doesn't apply to legendary and mythical Pokémon: they're all born with stats multiplied by ×{n}. See combat performance below.",
    es: "La nota de nacimiento no se aplica a Pokémon legendarios y míticos: todos nacen con los stats multiplicados por ×{n}. Mira el desempeño en combate abajo.",
  },
  numerosUsados: { pt: "Números usados", en: "Numbers used", es: "Números usados" },
  ivSomadoDe: { pt: "IV somado {n}/192", en: "IV total {n}/192", es: "IV sumado {n}/192" },
  nao: { pt: "Não", en: "No", es: "No" },
  faltamPara: {
    pt: (v: { n: string; band: string; color: string }) => <>↑ faltam <b className="tnum text-fg">{v.n}</b> para <b style={{ color: v.color }}>{v.band}</b></>,
    en: (v: { n: string; band: string; color: string }) => <>↑ <b className="tnum text-fg">{v.n}</b> to go for <b style={{ color: v.color }}>{v.band}</b></>,
    es: (v: { n: string; band: string; color: string }) => <>↑ faltan <b className="tnum text-fg">{v.n}</b> para <b style={{ color: v.color }}>{v.band}</b></>,
  },
  topo: { pt: "👑 Topo da escada: Divino", en: "👑 Top of the ladder: Divine", es: "👑 Cima de la escala: Divino" },
  potencialFinal: { pt: "Potencial na evolução final", en: "Potential at final evolution", es: "Potencial en la evolución final" },
  atingeV: { pt: "✓ Atinge o mercado", en: "✓ Reaches the market", es: "✓ Alcanza el mercado" },
  naoAtingeX: { pt: "✕ Não atinge o mercado", en: "✕ Doesn't reach the market", es: "✕ No alcanza el mercado" },
  formaFinal: {
    pt: "Este Pokémon já está na forma final: não há evolução para projetar.",
    en: "This Pokémon is already in its final form: there's no evolution to project.",
    es: "Este Pokémon ya está en su forma final: no hay evolución que proyectar.",
  },
  mesmosIv: {
    pt: "Usa os mesmos IV, qualidade, potência e shiny de agora. Evoluir nunca derruba a nota: ela vale ao menos a da forma anterior + 0,1 por evolução.",
    en: "Uses the same IV, quality, potency and shiny as now. Evolving never lowers the score: it's at least the previous form's + 0.1 per evolution.",
    es: "Usa los mismos IV, calidad, potencia y shiny de ahora. Evolucionar nunca baja la nota: vale al menos la de la forma anterior + 0,1 por evolución.",
  },
  deOndeNota: { pt: "De onde vem a nota", en: "Where the score comes from", es: "De dónde viene la nota" },
  ivSoma: { pt: "IV (soma)", en: "IV (total)", es: "IV (suma)" },
  pesoStat: { pt: "Peso de cada stat na nota", en: "Weight of each stat in the score", es: "Peso de cada stat en la nota" },
  pesaMais: {
    pt: (v: { stat: string; pct: string }) => <><b className="text-success">{v.stat}</b> pesa mais nesta espécie ({v.pct} da soma de nascença).</>,
    en: (v: { stat: string; pct: string }) => <><b className="text-success">{v.stat}</b> weighs the most for this species ({v.pct} of the birth total).</>,
    es: (v: { stat: string; pct: string }) => <><b className="text-success">{v.stat}</b> pesa más en esta especie ({v.pct} de la suma de nacimiento).</>,
  },
  distribuicao: {
    pt: "A distribuição de IV importa: dois Pokémon com a mesma soma podem ter notas diferentes se os pontos estiverem nos stats que a espécie mais valoriza.",
    en: "IV distribution matters: two Pokémon with the same total can have different scores if the points are in the stats the species values most.",
    es: "La distribución de IV importa: dos Pokémon con la misma suma pueden tener notas diferentes si los puntos están en los stats que la especie más valora.",
  },
  emCombate: { pt: "Em combate", en: "In combat", es: "En combate" },
  multStats: { pt: "Multiplicador de stats", en: "Stat multiplier", es: "Multiplicador de stats" },
  potenciaX: { pt: "Potência ×{n}", en: "Potency ×{n}", es: "Potencia ×{n}" },
  lendarioX: { pt: " · Lendário ×{n}", en: " · Legendary ×{n}", es: " · Legendario ×{n}" },
  poderRanking: { pt: "Poder (ranking)", en: "Power (ranking)", es: "Poder (clasificación)" },
  poderGinasio: { pt: "Poder (ginásio)", en: "Power (gym)", es: "Poder (gimnasio)" },
  combateExplica: {
    pt: "A nota mede a força de nascença. Golpes físicos usam ATK/DEF; especiais usam Sp.Atk/Sp.Def. O Poder do ranking usa a mesma força × nível.",
    en: "The score measures birth strength. Physical moves use ATK/DEF; special ones use Sp.Atk/Sp.Def. The ranking Power uses the same strength × level.",
    es: "La nota mide la fuerza de nacimiento. Los ataques físicos usan ATK/DEF; los especiales usan Sp.Atk/Sp.Def. El Poder de la clasificación usa la misma fuerza × nivel.",
  },
  especieIndisp: { pt: "Dados da espécie indisponíveis.", en: "Species data unavailable.", es: "Datos de la especie no disponibles." },
  derrotados: { pt: "Derrotados", en: "Defeated", es: "Derrotados" },
  capturados: { pt: "Capturados", en: "Caught", es: "Capturados" },
  nivelHunt: { pt: "Nível na hunt", en: "Hunt level", es: "Nivel en la hunt" },
  xpDerrota: { pt: "XP por derrota", en: "XP per defeat", es: "XP por derrota" },
  npcPaga: { pt: "O NPC paga", en: "NPC pays", es: "El NPC paga" },
  alcancePvp: { pt: "Alcance no PVP", en: "PvP range", es: "Alcance en PvP" },
  statsBase: { pt: "Stats-base", en: "Base stats", es: "Stats base" },
  tiposBatalha: { pt: "Tipos em batalha", en: "Types in battle", es: "Tipos en batalla" },
  forteContra: { pt: "Forte contra", en: "Strong against", es: "Fuerte contra" },
  fracoContra: { pt: "Fraco contra", en: "Weak against", es: "Débil contra" },
  resisteA: { pt: "Resiste a", en: "Resists", es: "Resiste a" },
  golpes: { pt: "Golpes", en: "Moves", es: "Ataques" },
  golpe: { pt: "Golpe", en: "Move", es: "Ataque" },
  tipo: { pt: "Tipo", en: "Type", es: "Tipo" },
  categoria: { pt: "Categoria", en: "Category", es: "Categoría" },
  danoBase: { pt: "Dano base", en: "Base damage", es: "Daño base" },
  cooldown: { pt: "Cooldown", en: "Cooldown", es: "Enfriamiento" },
  especial: { pt: "Especial", en: "Special", es: "Especial" },
  fisico: { pt: "Físico", en: "Physical", es: "Físico" },
  danoExplica: {
    pt: "O dano base entra na fórmula de combate do servidor: o dano final depende de nível, stats e tipo.",
    en: "Base damage goes into the server's combat formula: final damage depends on level, stats and type.",
    es: "El daño base entra en la fórmula de combate del servidor: el daño final depende del nivel, los stats y el tipo.",
  },
  drops: { pt: "Drops", en: "Drops", es: "Drops" },
  ondeEncontrar: { pt: "Onde encontrar", en: "Where to find", es: "Dónde encontrar" },
  nenhumaHunt: { pt: "Não aparece em nenhuma hunt.", en: "Doesn't appear in any hunt.", es: "No aparece en ninguna hunt." },
  boundary: {
    pt: "Não consegui mostrar esta parte da ficha. Feche e abra de novo; se repetir, avise o suporte.",
    en: "Couldn't show this part of the sheet. Close and open it again; if it keeps happening, let support know.",
    es: "No pude mostrar esta parte de la ficha. Ciérrala y ábrela de nuevo; si se repite, avisa al soporte.",
  },
  copiePrompt: { pt: "Copie (Ctrl+C) e cole no ChatGPT:", en: "Copy (Ctrl+C) and paste into ChatGPT:", es: "Copia (Ctrl+C) y pega en ChatGPT:" },
  falhaAbrir: { pt: "Falha ao abrir a ficha", en: "Failed to open the sheet", es: "Error al abrir la ficha" },
  tabEspecie: { pt: "Espécie", en: "Species", es: "Especie" },
  tabCalc: { pt: "Calculadora", en: "Calculator", es: "Calculadora" },
  fichaPokemon: { pt: "Ficha do Pokémon", en: "Pokémon sheet", es: "Ficha del Pokémon" },
  copiarTitle: {
    pt: "Copiar ficha estruturada para colar no ChatGPT",
    en: "Copy a structured sheet to paste into ChatGPT",
    es: "Copiar ficha estructurada para pegar en ChatGPT",
  },
  copiado: { pt: "Copiado!", en: "Copied!", es: "¡Copiado!" },
  copiarGpt: { pt: "Copiar p/ ChatGPT", en: "Copy for ChatGPT", es: "Copiar p/ ChatGPT" },
  fecharFicha: { pt: "Fechar a ficha", en: "Close the sheet", es: "Cerrar la ficha" },
  carregando: { pt: "Carregando", en: "Loading", es: "Cargando" },
});

const STAT_LABEL: [key: string, label: string, ivKey: string][] = [
  ["hp", "HP", "hp"],
  ["atk", "ATK", "atk"],
  ["def", "DEF", "def"],
  ["spAtk", "SP.ATK", "spAtk"],
  ["spDef", "SP.DEF", "spDef"],
  ["speed", "SPD", "speed"],
];
const BASE_KEY: Record<string, keyof Species> = { hp: "baseHp", atk: "baseAtk", def: "baseDef", spAtk: "baseSpAtk", spDef: "baseSpDef", speed: "baseSpeed" };
const GRADE_BANDS: StrMsg[] = [
  { pt: "Extremamente fraco", en: "Extremely weak", es: "Extremadamente débil" },
  { pt: "Fraco", en: "Weak", es: "Débil" },
  { pt: "Mediano", en: "Average", es: "Mediano" },
  { pt: "Razoável", en: "Fair", es: "Razonable" },
  { pt: "Bom", en: "Good", es: "Bueno" },
  { pt: "Forte", en: "Strong", es: "Fuerte" },
  { pt: "Poderoso", en: "Powerful", es: "Poderoso" },
  { pt: "Mítico", en: "Mythic", es: "Mítico" },
  { pt: "Lendário", en: "Legendary", es: "Legendario" },
  { pt: "Divino", en: "Divine", es: "Divino" },
];
const GRADE_COLORS = ["#8a8a8a", "#ff7a59", "#f08a3c", "#5fd6a4", "#4fb4c2", "#4a8fd0", "#b05ad6", "#ff8fb1", "#ffd56b", "#ff7ac8"];
/** Chance de cada potência na captura e o bônus que ela dá em todos os stats (as tabelas do jogo). */
const POTENCY = [
  { p: 1, chance: 74.5, casas: 1, bonus: "—" },
  { p: 2, chance: 20, casas: 1, bonus: "+5%" },
  { p: 3, chance: 5, casas: 2, bonus: "+10%" },
  { p: 4, chance: 0.5, casas: 2, bonus: "+25%" },
  { p: 5, chance: 0.005, casas: 4, bonus: "+100%" },
];
const POTENCY_COLOR = ["#d9b8c4", "#5fd6a4", "#6cb6ff", "#c48bff", "#ff8fb1"];

// ---------------------------------------------------------------- peças
function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`border-t border-line pt-4 ${className}`}>
      {title && <h4 className="mb-3 font-display text-[15px] font-bold leading-tight text-fg">{title}</h4>}
      {children}
    </section>
  );
}

function Fact({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-tile px-3 py-2.5">
      <div className="truncate text-xs font-medium text-mute">{label}</div>
      <div className="tnum mt-0.5 font-display text-lg font-bold leading-tight sm:text-xl" style={tone ? { color: tone } : undefined}>{value}</div>
      {sub && <div className="tnum text-[11px] leading-tight text-mute">{sub}</div>}
    </div>
  );
}

function Radar({ values, max, size = 170 }: { values: number[]; max: number; size?: number }) {
  const t = useT();
  const c = size / 2;
  const r = size / 2 - 22;
  const pt = (i: number, k: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
    return [c + Math.cos(a) * r * k, c + Math.sin(a) * r * k] as const;
  };
  const poly = (k: number[]) => k.map((v, i) => pt(i, v).join(",")).join(" ");
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={t(m.grafico)} className="shrink-0">
      {[0.33, 0.66, 1].map((k) => (
        <polygon key={k} points={poly(Array(6).fill(k))} fill="none" stroke="rgb(var(--line))" strokeWidth="1" />
      ))}
      {STAT_LABEL.map(([, label], i) => {
        const [x, y] = pt(i, 1.2);
        return <text key={label} x={x} y={y} fill="rgb(var(--mute))" fontSize="8.5" fontWeight="600" textAnchor="middle" dominantBaseline="middle">{label}</text>;
      })}
      <polygon points={poly(values.map((v) => Math.max(0.04, v / max)))} fill="rgba(111,212,124,.22)" stroke="#5fd6a4" strokeWidth="1.6" />
    </svg>
  );
}

function StatBars({ rows }: { rows: { label: string; value: number; iv?: number; max: number; color?: string }[] }) {
  const t = useT();
  return (
    <ul className="min-w-[11rem] flex-1 space-y-1.5">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-2 text-xs">
          <span className="w-12 shrink-0 font-medium text-mute">{r.label}</span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
            <span className="block h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, (r.value / r.max) * 100))}%`, background: r.color ?? "#5fd6a4" }} />
          </span>
          <span className="tnum w-14 shrink-0 text-right font-semibold">{fmtInt(r.value)}</span>
          {r.iv !== undefined && <span className="tnum w-12 shrink-0 text-right text-[11px] font-semibold" style={{ color: ivStatColor(r.iv).color }} title={t(m.ivSorteado)}>IV {r.iv}</span>}
        </li>
      ))}
    </ul>
  );
}

function EvoBox({ e, current, note }: { e: EvolutionBrief; current?: boolean; note?: string }) {
  return (
    <div className={`flex w-24 flex-col items-center rounded-lg px-1 py-1.5 text-center ${current ? "bg-[#b66bff]/15" : "bg-tile opacity-80"}`}>
      <PokemonSprite looktype={e.looktype} size={44} />
      <span className="w-full truncate text-xs font-semibold">{e.name}</span>
      {note && <span className="tnum text-[10px] text-mute">{note}</span>}
    </div>
  );
}

function Evolution({ ev, self }: { ev: SpeciesPayload["evolution"]; self: EvolutionBrief }) {
  const t = useT();
  if (!ev.prev && !ev.next) return <p className="text-sm text-mute">{t(m.naoEvolui)}</p>;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {ev.prev && (
        <>
          <EvoBox e={ev.prev} />
          <span className="tnum text-xs font-medium text-mute">{t(m.nvSeta, { n: fmtInt(ev.prevLevel) })}</span>
        </>
      )}
      <EvoBox e={self} current />
      {ev.next && (
        <>
          <span className="tnum text-xs font-medium text-mute">{t(m.setaNv, { n: fmtInt(ev.level) })}</span>
          <EvoBox e={ev.next} />
        </>
      )}
    </div>
  );
}

const FAIXA_ID = ["extremamente-fraco", "fraco", "mediano", "razoavel", "bom", "forte", "poderoso", "mitico", "legendario", "divino"];
const faixaIdx = (id?: string) => Math.max(0, FAIXA_ID.indexOf(id ?? ""));

/** Fonte única para Nota, faixa e IV total entre as abas Pokémon, Calculadora e o texto copiado. */
function resolvedSummary(d: PokemonSheetPayload) {
  const p = d.pokemon;
  const ivs = p.ivs ?? {};
  const ivVals = Object.values(ivs).filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const ivTotal = ivVals.length > 0 ? ivVals.reduce((s, v) => s + v, 0) : (d.calc?.ivTotal ?? 0);
  const isLegendary = Boolean(d.calc?.lendario);
  const nota = isLegendary ? null : (d.calc?.nota ?? p.nota ?? null);
  const gradeIdx = d.calc?.faixa
    ? faixaIdx(d.calc.faixa)
    : nota != null
      ? Math.min(9, Math.max(0, Math.ceil(nota) - 1))
      : 0;
  return { ivTotal, isLegendary, nota, gradeIdx };
}

// -------------------------------------------------------------- aba Pokémon
function PokemonTab({ d }: { d: PokemonSheetPayload }) {
  const t = useT();
  const p = d.pokemon;
  const ivs = p.ivs ?? {};
  const stats = p.stats ?? {};
  const tipos = p.tipos ?? [];
  const { ivTotal, isLegendary, nota, gradeIdx } = resolvedSummary(d);
  const maxStat = Math.max(...Object.values(stats), 1);
  const bases = d.bases ?? {};
  const maxBase = Math.max(...Object.values(bases), 1);
  const xpNivel = p.xpNivel ?? 0;
  const xpProximo = p.xpProximo ?? 0;
  const hasXpBar = p.xpProximo != null && p.xpNivel != null;
  const refino = p.refino ?? {};
  const self: EvolutionBrief = { pokeId: p.speciesId, name: p.nome, looktype: p.looktype };
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_15rem]">
        <div className="min-w-0 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-bold sm:text-2xl">{p.nome}</h3>
            {(p.refinoTotal ?? 0) > 0 && <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">+{p.refinoTotal}</span>}
            {p.shiny && <span title="Shiny">✨</span>}
            <span className="tnum rounded-full bg-tile px-2 py-0.5 text-xs font-medium">{t(m.nv, { n: fmtInt(p.level) })}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">{tipos.map((tp) => <TypeChip key={tp} type={tp} />)}</div>
          {d.owner && (
            <p className="text-xs text-mute">
              {d.listing ? t(m.aVendaPor) : t(m.doJogador)} <b className="text-fg">{d.owner}</b>
              {d.listing && <> · <b className={`tnum ${d.listing.currency === "orb" ? "text-fg" : "text-coin"}`}>{fmtInt(d.listing.price)} {d.listing.currency === "orb" ? t(m.gemas) : t(m.gold)}</b>{d.listing.qty > 1 ? t(m.cada) : ""}</>}
            </p>
          )}
          <p className="text-xs text-mute">{t(m.alcance, { r: `${rangeBadge(d.range)} ${rangeText(d.range)}` })}{p.tmElemental ? ` · Z-Move ${p.tmElemental}` : ""}</p>
          <div className="grid grid-cols-3 gap-2">
            <Fact label={t(m.potencia)} value={`P${p.potencia}`} tone={POTENCY_COLOR[p.potencia - 1]} />
            <Fact label={t(m.qualidade)} value={fmtDec(p.quality, 3)} tone="#ff8fb1" />
            <Fact label={t(m.ivSomado)} value={<>{fmtInt(ivTotal)}<span className="text-sm text-mute">/192</span></>} tone="#6cb6ff" />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Fact
              label={t(m.poderPve)}
              value={<span className="inline-flex items-center gap-1"><Swords className="size-4 shrink-0" aria-hidden />{fmtShort(d.pvePower)}</span>}
              sub={t(m.ranking, { n: fmtInt(p.poder) })}
            />
            <Fact label={t(m.hpCombate)} value={fmtInt(d.combatHp)} />
            <Fact
              label={t(m.poderPvp)}
              value={<span className="inline-flex items-center gap-1"><Swords className="size-4 shrink-0" aria-hidden />{fmtInt(d.pvpPower)}</span>}
              sub={t(m.contaComoNv, { n: fmtInt(d.pvpLevel) })}
              tone={VIOLET}
            />
          </div>
        </div>
        <div className="flex flex-col items-center justify-center rounded-lg bg-tile px-3 py-3 text-center">
          <PokemonSprite looktype={p.shiny && p.lookShiny ? p.lookShiny : p.looktype} size={96} />
          <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-mute">{t(m.notaLabel)}</div>
          {isLegendary || nota == null ? (
            <div className="mt-1 text-sm font-semibold text-fg">{t(m.lendarioMitico)}</div>
          ) : (
            <>
              <div className="tnum font-display text-3xl font-bold leading-tight" style={{ color: GRADE_COLORS[gradeIdx] }}>
                {fmtDec(nota, 3)}<span className="text-sm text-mute"> / {fmtDec(10, 1)}</span>
              </div>
              <div className="text-xs font-semibold" style={{ color: GRADE_COLORS[gradeIdx] }}>{t(GRADE_BANDS[gradeIdx])}</div>
              <div className="mt-1.5 flex w-full gap-0.5" aria-hidden>
                {GRADE_COLORS.map((c, i) => <span key={c} className="h-1.5 flex-1 rounded-sm" style={{ background: i <= gradeIdx ? c : "rgb(var(--line))" }} />)}
              </div>
            </>
          )}
        </div>
      </div>

      <Card title={t(m.statsAtuais)}>
        <div className="flex flex-wrap items-center justify-center gap-3 sm:flex-nowrap">
          <Radar values={STAT_LABEL.map(([k]) => stats[k] ?? 0)} max={maxStat} />
          <StatBars rows={STAT_LABEL.map(([k, label, iv]) => ({ label, value: stats[k] ?? 0, iv: ivs[iv], max: maxStat }))} />
        </div>
        <p className="mt-2 text-[11px] leading-snug text-mute">{t(m.ivExplica)}</p>
      </Card>

      {d.bases && (
        <Card title={t(m.statsBaseEspecie)}>
          <StatBars
            rows={STAT_LABEL.map(([k, label]) => ({ label, value: bases[k] ?? 0, max: maxBase, color: refino[k] ? "#5fd6a4" : VIOLET }))}
          />
          {(p.refinoTotal ?? 0) > 0 && <p className="mt-2 text-[11px] text-mute">{t(m.refinados, { n: p.refinoTotal })}</p>}
        </Card>
      )}

      {d.species && <Card title={t(m.evolucao)}><Evolution ev={d.evolution} self={self} /></Card>}

      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <Card title={t(m.experiencia)}>
          {hasXpBar && (
            <>
              <div className="h-2 overflow-hidden rounded-full bg-raised">
                <div className="h-full rounded-full bg-info" style={{ width: `${Math.min(100, ((p.xp - xpNivel) / Math.max(1, xpProximo - xpNivel)) * 100)}%` }} />
              </div>
              <div className="tnum mt-1 text-right text-[11px] text-mute">{fmtInt(p.xp - xpNivel)} / {fmtInt(xpProximo - xpNivel)} xp</div>
            </>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Fact label={t(m.xpAcumulado)} value={fmtShort(p.xp)} />
            {hasXpBar && <Fact label={t(m.faltam)} value={fmtShort(Math.max(0, xpProximo - p.xp))} />}
          </div>
        </Card>
        <Card title={t(m.identidade)}>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-xs text-mute">{t(m.identidade)}</dt><dd className="tnum font-semibold" style={{ color: VIOLET }}>#{p.id}</dd></div>
            <div><dt className="text-xs text-mute">{t(m.capturadoEm)}</dt><dd className="font-semibold">{p.caughtAt ? new Date(p.caughtAt).toLocaleDateString(locale()) : "—"}</dd></div>
            {typeof p.caughtBy === "string" && p.caughtBy && <div className="col-span-2"><dt className="text-xs text-mute">{t(m.capturadoPor)}</dt><dd className="font-semibold">{p.caughtBy}</dd></div>}
            <div className="col-span-2"><dt className="text-xs text-mute">{t(m.especie)}</dt><dd className="font-semibold">#{p.speciesId} {p.nome}</dd></div>
          </dl>
        </Card>
      </div>

      <Card title={t(m.potenciaDeste)}>
        <div className="grid grid-cols-5 gap-1.5">
          {POTENCY.map((x) => {
            const mine = x.p === p.potencia;
            return (
              <div key={x.p} className={`rounded-lg px-1 py-2 text-center ${mine ? "" : "bg-tile"}`} style={mine ? { background: `${POTENCY_COLOR[x.p - 1]}24` } : undefined}>
                {mine && <div className="text-[10px] font-medium text-mute">{t(m.eEste)}</div>}
                <div className="font-display text-base font-bold" style={{ color: POTENCY_COLOR[x.p - 1] }}>P{x.p}</div>
                <div className="tnum text-[11px] font-semibold">{`${fmtDec(x.chance, x.casas)}%`}</div>
                <div className="tnum text-[11px] font-medium text-success">{x.bonus}</div>
              </div>
            );
          })}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-mute">{t(m.potenciaExplica)}</p>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------ aba Calculadora
const STAT_NOME: Record<string, string> = { hp: "HP", atk: "ATK", def: "DEF", spAtk: "SP.ATK", spDef: "SP.DEF", speed: "SPD" };
const pctTxt = (v?: number) => `${Math.round((v ?? 0) * 100)}%`;

function Axis({ label, pct, right, lead }: { label: string; pct: number; right: React.ReactNode; lead?: boolean }) {
  return (
    <li className="flex items-center gap-2 text-xs">
      <span className="w-[5.5rem] shrink-0 leading-tight">
        <span className={`block font-medium ${lead ? "text-success" : ""}`}>{label}</span>
        <span className="tnum text-[10px] text-mute">{pctTxt(pct)}</span>
      </span>
      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-raised">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(2, pct * 100)}%`, background: lead ? "#5fd6a4" : VIOLET }} />
      </span>
      <span className="tnum w-14 shrink-0 text-right font-semibold">{right}</span>
    </li>
  );
}

function MercadoBadge({ ok, min }: { ok: boolean; min: number }) {
  const t = useT();
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${ok ? "bg-success/10 text-success" : "bg-tile text-mute"}`}>
      <span aria-hidden>{ok ? "✓" : "✕"}</span>
      {ok ? t(m.atinge) : t(m.naoAtinge)} {t(m.mercadoReq, { n: fmtDec(min, 1) })}
    </span>
  );
}

function CalcTab({ d, calc }: { d: PokemonSheetPayload; calc: CalcPayload }) {
  const p = d.pokemon;
  const ivs = p.ivs ?? {};
  const c = calc.combate;
  const { ivTotal, isLegendary, nota, gradeIdx } = resolvedSummary(d);
  const color = GRADE_COLORS[gradeIdx];
  const prox = calc.proxima;
  const t = useT();
  return (
    <div className="space-y-5">
      <p className="text-xs leading-snug text-mute">{t(m.notaExplica, { nome: p.nome })}</p>

      {isLegendary || nota == null ? (
        <Card title={t(m.lendarioMitico)}>
          <p className="text-sm text-mute">{t(m.lendarioExplica, { n: c.lendario ?? 4 })}</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-[1fr_15rem]">
            <Card title={t(m.numerosUsados)} className="!border-t-0 !pt-0">
              <div className="grid grid-cols-6 gap-1.5">
                {STAT_LABEL.map(([, label, k]) => (
                  <div key={k} className="rounded-lg bg-tile px-1 py-1.5 text-center">
                    <div className="text-[10px] font-medium text-mute">{label}</div>
                    <div className="tnum font-display text-base font-bold">{ivs[k] ?? "—"}</div>
                  </div>
                ))}
              </div>
              <p className="tnum mt-1 text-right text-[11px] text-mute">{t(m.ivSomadoDe, { n: fmtInt(ivTotal) })}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Fact label={t(m.qualidade)} value={fmtDec(p.quality, 3)} tone="#ff8fb1" />
                <Fact label={t(m.potencia)} value={`P${p.potencia}`} tone={POTENCY_COLOR[p.potencia - 1]} />
                <Fact label="Shiny" value={p.shiny ? "✨ ×3" : t(m.nao)} tone={p.shiny ? "#ff8fb1" : undefined} />
              </div>
            </Card>
            <div className="flex flex-col items-center justify-center rounded-lg bg-tile px-3 py-3 text-center">
              <PokemonSprite looktype={p.shiny && p.lookShiny ? p.lookShiny : p.looktype} size={84} />
              <div className="mt-1 text-[11px] font-semibold uppercase tracking-wider text-mute">{t(m.notaLabel)}</div>
              <div className="tnum font-display text-3xl font-bold leading-tight" style={{ color }}>{fmtDec(nota, 3)}<span className="text-sm text-mute"> / {fmtDec(10, 1)}</span></div>
              <div className="text-xs font-semibold" style={{ color }}>{t(GRADE_BANDS[gradeIdx])}</div>
              <div className="mt-1.5 flex w-full gap-0.5" aria-hidden>
                {GRADE_COLORS.map((cc, i) => <span key={cc} className="h-1.5 flex-1 rounded-sm" style={{ background: i <= gradeIdx ? cc : "rgb(var(--line))" }} />)}
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-mute">
                {prox ? (
                  t(m.faltamPara, { n: fmtDec(prox.falta, 3), band: t(GRADE_BANDS[faixaIdx(prox.faixa)]), color: GRADE_COLORS[faixaIdx(prox.faixa)] })
                ) : t(m.topo)}
              </p>
            </div>
          </div>
          <MercadoBadge ok={!!calc.mercado} min={calc.mercadoMin} />

          <Card title={t(m.potencialFinal)}>
            {calc.finais && calc.finais.length > 0 ? (
              <ul className="grid gap-2 sm:grid-cols-2">
                {calc.finais.map((f) => {
                  const fi = faixaIdx(f.faixa);
                  return (
                    <li key={f.pokeId} className="flex items-center gap-2.5 rounded-lg bg-tile px-2.5 py-2">
                      <PokemonSprite looktype={f.looktype} size={48} />
                      <div className="min-w-0 flex-1 leading-tight">
                        <div className="truncate text-sm font-semibold">{f.name}</div>
                        <div className="tnum text-sm">N= <b style={{ color: GRADE_COLORS[fi] }}>{fmtDec(f.nota, 3)}</b> <span className="text-xs font-medium" style={{ color: GRADE_COLORS[fi] }}>{t(GRADE_BANDS[fi])}</span></div>
                        <div className={`text-[11px] ${f.mercado ? "text-success" : "text-mute"}`}>{f.mercado ? t(m.atingeV) : t(m.naoAtingeX)}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-sm text-mute">{t(m.formaFinal)}</p>}
            <p className="mt-2 text-[11px] leading-snug text-mute">{t(m.mesmosIv)}</p>
          </Card>

          <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
            <Card title={t(m.deOndeNota)}>
              <ul className="space-y-2">
                <Axis label={t(m.ivSoma)} pct={calc.eixos?.iv ?? 0} right={pctTxt(calc.eixos?.iv)} />
                <Axis label={t(m.qualidade)} pct={calc.eixos?.qualidade ?? 0} right={pctTxt(calc.eixos?.qualidade)} />
                <Axis label={t(m.potencia)} pct={calc.eixos?.potencia ?? 0} right={pctTxt(calc.eixos?.potencia)} />
                <Axis label="Shiny" pct={calc.eixos?.shiny ?? 0} right={pctTxt(calc.eixos?.shiny)} />
              </ul>
            </Card>
            <Card title={t(m.pesoStat)}>
              {calc.stats && calc.stats[0] && (
                <p className="mb-2 text-xs text-mute">{t(m.pesaMais, { stat: STAT_NOME[calc.stats[0].key], pct: pctTxt(calc.stats[0].pct) })}</p>
              )}
              <ul className="space-y-1.5">
                {(calc.stats ?? []).map((s, i) => <Axis key={s.key} label={STAT_NOME[s.key]} pct={s.pct} right={fmtInt(s.valor)} lead={i === 0} />)}
              </ul>
              <p className="mt-2 text-[11px] leading-snug text-mute">{t(m.distribuicao)}</p>
            </Card>
          </div>
        </>
      )}

      <Card title={t(m.emCombate)}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Fact label={t(m.multStats)} value={`×${fmtDec(c.mult, 2)}`} sub={`${t(m.potenciaX, { n: fmtDec(c.potencia, 2) })}${c.shiny ? ` · Shiny ×${c.shiny}` : ""}${c.lendario ? t(m.lendarioX, { n: c.lendario }) : ""}`} />
          <Fact label={t(m.poderRanking)} value={<span className="inline-flex items-center gap-1"><Swords className="size-4 shrink-0" aria-hidden />{fmtInt(c.poderRanking)}</span>} sub={t(m.nv, { n: fmtInt(p.level) })} />
          <Fact label={t(m.poderGinasio)} value={<span className="inline-flex items-center gap-1"><Swords className="size-4 shrink-0" aria-hidden />{fmtInt(c.poderGinasio)}</span>} sub={t(m.contaComoNv, { n: fmtInt(c.nivelGinasio) })} tone={VIOLET} />
          <Fact label={t(m.hpCombate)} value={fmtInt(d.combatHp)} />
        </div>
        <p className="mt-2 text-[11px] leading-snug text-mute">{t(m.combateExplica)}</p>
      </Card>
    </div>
  );
}

// --------------------------------------------------------------- aba Espécie
function SpeciesTab({ d }: { d: SpeciesPayload }) {
  const s = d.species;
  const types = useMemo(() => (s ? [s.type1, s.type2].filter(Boolean) as string[] : []), [s]);
  const tt = useT();
  if (!s) return <p className="py-8 text-center text-mute">{tt(m.especieIndisp)}</p>;
  const weak = TYPES.filter((t) => effectiveness(t, types) > 1).map((t) => ({ t, m: effectiveness(t, types) }));
  const resist = TYPES.filter((t) => effectiveness(t, types) < 1).map((t) => ({ t, m: effectiveness(t, types) }));
  const strong = TYPES.filter((t) => types.some((own) => effectiveness(own, [t]) > 1));
  const maxBase = Math.max(s.baseHp, s.baseAtk, s.baseDef, s.baseSpAtk, s.baseSpDef, s.baseSpeed, 1);
  const self: EvolutionBrief = { pokeId: s.pokeId, name: s.name, looktype: s.looktype };
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <div className="min-w-0 space-y-2.5">
          <div className="tnum text-xs font-medium text-mute">#{s.pokeId}</div>
          <h3 className="-mt-1.5 text-xl font-bold sm:text-2xl">{s.name}</h3>
          <div className="flex flex-wrap gap-1.5">{types.map((t) => <TypeChip key={t} type={t} />)}</div>
          <div className="grid grid-cols-2 gap-2">
            <Fact label={tt(m.derrotados)} value={d.pokedex.defeated != null ? fmtInt(d.pokedex.defeated) : "—"} />
            <Fact label={tt(m.capturados)} value={d.pokedex.captured != null ? fmtInt(d.pokedex.captured) : "—"} tone="#ff8fb1" />
          </div>
        </div>
        <div className="flex items-center justify-center rounded-lg bg-tile">
          <PokemonSprite looktype={s.looktype} size={104} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Fact label={tt(m.nivelHunt)} value={fmtInt(s.huntLevel)} />
        <Fact label={tt(m.xpDerrota)} value={fmtInt(s.experience)} />
        <Fact label={tt(m.npcPaga)} value={s.sellValue != null ? fmtInt(s.sellValue) : "—"} tone="#ff8fb1" />
        <Fact label={tt(m.alcancePvp)} value={rangeBadge(d.range)} sub={rangeText(d.range)} />
      </div>

      <Card title={tt(m.evolucao)}><Evolution ev={d.evolution} self={self} /></Card>

      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <Card title={tt(m.statsBase)}>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Radar size={150} max={maxBase} values={STAT_LABEL.map(([k]) => Number(s[BASE_KEY[k]]) || 0)} />
            <StatBars rows={STAT_LABEL.map(([k, label]) => ({ label, value: Number(s[BASE_KEY[k]]) || 0, max: maxBase, color: VIOLET }))} />
          </div>
        </Card>
        <Card title={tt(m.tiposBatalha)}>
          <div className="space-y-2">
            <div><div className="mb-1 text-xs font-medium text-mute">{tt(m.forteContra)}</div><div className="flex flex-wrap gap-1">{strong.length ? strong.map((t) => <TypeChip key={t} type={t} mult={2} />) : <span className="text-xs text-mute">—</span>}</div></div>
            <div><div className="mb-1 text-xs font-medium text-mute">{tt(m.fracoContra)}</div><div className="flex flex-wrap gap-1">{weak.length ? weak.map((x) => <TypeChip key={x.t} type={x.t} mult={x.m} />) : <span className="text-xs text-mute">—</span>}</div></div>
            <div><div className="mb-1 text-xs font-medium text-mute">{tt(m.resisteA)}</div><div className="flex flex-wrap gap-1">{resist.length ? resist.map((x) => <TypeChip key={x.t} type={x.t} mult={x.m} />) : <span className="text-xs text-mute">—</span>}</div></div>
          </div>
        </Card>
      </div>

      <Card title={tt(m.golpes)}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[26rem] text-sm">
            <thead className="text-left text-[11px] text-mute"><tr><th className="py-1 font-semibold">{tt(m.golpe)}</th><th className="font-semibold">{tt(m.tipo)}</th><th className="font-semibold">{tt(m.categoria)}</th><th className="text-right font-semibold">{tt(m.danoBase)}</th><th className="text-right font-semibold">{tt(m.cooldown)}</th></tr></thead>
            <tbody>
              {s.attacks.map((a) => (
                <tr key={a.name} className="border-t border-line">
                  <td className="py-1.5 font-medium">{a.name}</td>
                  <td><TypeChip type={a.type} /></td>
                  <td className="text-mute">{a.category === "SPECIAL" ? tt(m.especial) : tt(m.fisico)}</td>
                  <td className="tnum text-right font-semibold">{fmtInt(a.power)}</td>
                  <td className="tnum text-right text-mute">{Math.round(a.cooldownMs / 1000)}s</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-mute">{tt(m.danoExplica)}</p>
      </Card>

      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <Card title={tt(m.drops)}>
          <ul className="space-y-1 text-sm">
            {s.loot.filter((l) => l.chance > 0).map((l) => (
              <li key={l.name} className="flex justify-between gap-2 border-b border-line pb-1 last:border-0">
                <span className="truncate font-semibold">{l.name}</span>
                <span className="tnum shrink-0 text-mute">{l.minCount === l.maxCount ? l.minCount : `${l.minCount}–${l.maxCount}`}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={tt(m.ondeEncontrar)}>
          {d.foundIn.length ? (
            <ul className="space-y-1 text-sm">
              {d.foundIn.map((h) => (
                <li key={h.slug} className="flex justify-between gap-2"><span className="truncate font-semibold">{h.name}</span><span className="tnum shrink-0 text-mute">{tt(m.nv, { n: fmtInt(h.level) })}</span></li>
              ))}
            </ul>
          ) : <p className="text-sm text-mute">{tt(m.nenhumaHunt)}</p>}
        </Card>
      </div>
    </div>
  );
}

/** Um dado inesperado na ficha não pode apagar o painel inteiro: mostra o aviso só dentro da janela. */
class SheetBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error("ficha do Pokémon", error);
  }
  render() {
    return this.state.failed ? (
      <p className="py-10 text-center text-sm text-danger" role="alert">{tr(m.boundary)}</p>
    ) : (
      this.props.children
    );
  }
}

// ----------------------------------------------------------------- janela
/** De onde vem a ficha: um Pokémon de uma conta sua, um Pokémon em mãos (anúncio da vitrine), um jogador do chat ou um anúncio. */
export type SheetSource =
  | { kind: "own"; account: number; id: number }
  | { kind: "pokemon"; pokemon: Record<string, unknown>; listing?: SheetListing }
  | { kind: "public"; nick: string; id: number }
  | { kind: "listing"; id: number };

const loadSheet = (s: SheetSource) =>
  s.kind === "own" ? teamApi.pokemon(s.account, s.id)
  : s.kind === "pokemon" ? teamApi.fromPokemon(s.pokemon, s.listing)
  : s.kind === "public" ? teamApi.publicPokemon(s.nick, s.id)
  : teamApi.listing(s.id);

const POTENCY_BONUS: Record<number, StrMsg> = {
  1: { pt: "sem bônus", en: "no bonus", es: "sin bonus" },
  2: { pt: "+5% em todos os stats", en: "+5% to all stats", es: "+5% en todos los stats" },
  3: { pt: "+10% em todos os stats", en: "+10% to all stats", es: "+10% en todos los stats" },
  4: { pt: "+25% em todos os stats", en: "+25% to all stats", es: "+25% en todos los stats" },
  5: { pt: "+100% em todos os stats", en: "+100% to all stats", es: "+100% en todos los stats" },
};

function bandLabel(faixa?: string, nota?: number | null): string {
  if (faixa) return tr(GRADE_BANDS[faixaIdx(faixa)]);
  if (nota != null) return tr(GRADE_BANDS[Math.min(9, Math.max(0, Math.ceil(nota) - 1))]);
  return "";
}

function formatForChatGpt(d: PokemonSheetPayload): string {
  const pk = d.pokemon;
  const sp = d.species;
  // texto copiado pela pessoa: sai no idioma do app
  const L = (pt: string, en: string, es: string) => tr({ pt, en, es });
  const simNao = (v: unknown) => (v ? L("sim", "yes", "sí") : L("não", "no", "no"));
  const titleName = pk?.nome || sp?.name || "Pokémon";
  const lines: string[] = [
    L(`# ${titleName} — ficha do PokeIdle`, `# ${titleName} — PokeIdle sheet`, `# ${titleName} — ficha de PokeIdle`),
    "",
    L(
      "Ficha de um pokemon do PokeIdle, um MMO idle de pokemon. Os números são os do jogo, que tem regras próprias: use a regra de cálculo do fim desta ficha, e não a dos jogos oficiais.",
      "Sheet for a Pokémon from PokeIdle, an idle Pokémon MMO. The numbers are the game's, which has its own rules: use the calculation rules at the end of this sheet, not the ones from the official games.",
      "Ficha de un Pokémon de PokeIdle, un MMO idle de Pokémon. Los números son los del juego, que tiene reglas propias: usa la regla de cálculo del final de esta ficha, y no la de los juegos oficiales.",
    ),
  ];

  if (pk) {
    const types = (pk.tipos?.length ? pk.tipos : [sp?.type1, sp?.type2].filter(Boolean)).join(" / ");
    const { ivTotal, isLegendary, nota: notaVal } = resolvedSummary(d);
    const pot = pk.potencia ?? 1;
    const potDesc = POTENCY_BONUS[pot] ? ` (${tr(POTENCY_BONUS[pot])})` : "";
    const faixaLabel = bandLabel(d.calc?.faixa, notaVal);

    lines.push("", L("## O pokemon", "## The Pokémon", "## El Pokémon"), "");
    const spLine = `${sp?.name || pk.nome} (#${pk.speciesId})${types ? ` — ${types}` : ""}`;
    lines.push(L(`- Espécie: ${spLine}`, `- Species: ${spLine}`, `- Especie: ${spLine}`));
    lines.push(`- Shiny: ${simNao(pk.shiny)}`);
    lines.push(L(`- Nível: ${pk.level}`, `- Level: ${pk.level}`, `- Nivel: ${pk.level}`));
    lines.push(L(`- Potência: P${pot}${potDesc}`, `- Potency: P${pot}${potDesc}`, `- Potencia: P${pot}${potDesc}`));
    if (pk.quality != null) {
      const qPct = Math.round(percentilQualidade(pk.quality) * 100);
      lines.push(
        L(
          `- Qualidade: ${pk.quality} (melhor que ${qPct}% dos nascimentos)`,
          `- Quality: ${pk.quality} (better than ${qPct}% of births)`,
          `- Calidad: ${pk.quality} (mejor que el ${qPct}% de los nacimientos)`,
        ),
      );
    }
    lines.push(L(`- IV somado: ${ivTotal} de 192`, `- IV total: ${ivTotal} of 192`, `- IV sumado: ${ivTotal} de 192`));
    if (isLegendary) {
      lines.push(L(`- Nota da Calculadora: Lendário/Mítico (sem nota)`, `- Calculator score: Legendary/Mythical (no score)`, `- Nota de la Calculadora: Legendario/Mítico (sin nota)`));
    } else if (notaVal != null) {
      const fx = faixaLabel ? ` (${faixaLabel})` : "";
      lines.push(L(`- Nota da Calculadora: ${notaVal} de 10${fx}`, `- Calculator score: ${notaVal} of 10${fx}`, `- Nota de la Calculadora: ${notaVal} de 10${fx}`));
    }
    if (pk.poder != null) lines.push(L(`- Poder: ${fmtInt(pk.poder)}`, `- Power: ${fmtInt(pk.poder)}`, `- Poder: ${fmtInt(pk.poder)}`));
    if (d.pvpPower)
      lines.push(
        L(
          `- Poder PVP: ${fmtInt(d.pvpPower)} (Nível PVP: ${d.pvpLevel})`,
          `- PvP power: ${fmtInt(d.pvpPower)} (PvP level: ${d.pvpLevel})`,
          `- Poder PvP: ${fmtInt(d.pvpPower)} (Nivel PvP: ${d.pvpLevel})`,
        ),
      );
    if (d.combatHp)
      lines.push(
        L(
          `- HP de combate: ${fmtInt(d.combatHp)} (o HP do stat × 12)`,
          `- Combat HP: ${fmtInt(d.combatHp)} (the HP stat × 12)`,
          `- HP de combate: ${fmtInt(d.combatHp)} (el HP del stat × 12)`,
        ),
      );

    // Tabela de Stats
    const hasRefino = Boolean(pk.refino && Object.values(pk.refino).some((v) => (v ?? 0) > 0));
    lines.push("", "## Stats", "");
    if (hasRefino) {
      lines.push(
        L(
          `| Stat | Base da espécie | Refino | IV (1–32) | Stat atual (nível ${pk.level}) |`,
          `| Stat | Species base | Refine | IV (1–32) | Current stat (level ${pk.level}) |`,
          `| Stat | Base de la especie | Refino | IV (1–32) | Stat actual (nivel ${pk.level}) |`,
        ),
      );
      lines.push("|---|---|---|---|---|");
    } else {
      lines.push(
        L(
          `| Stat | Base da espécie | IV (1–32) | Stat atual (nível ${pk.level}) |`,
          `| Stat | Species base | IV (1–32) | Current stat (level ${pk.level}) |`,
          `| Stat | Base de la especie | IV (1–32) | Stat actual (nivel ${pk.level}) |`,
        ),
      );
      lines.push("|---|---|---|---|");
    }
    let sumBase = 0;
    let sumRef = 0;
    let sumIv = 0;
    let sumStat = 0;
    let hasBase = false;
    for (const [key, label, ivKey] of STAT_LABEL) {
      const refVal = pk.refino?.[key] ?? 0;
      const spBase = sp ? (sp[BASE_KEY[key]] as number | undefined) : undefined;
      const baseVal = typeof spBase === "number" ? spBase : typeof d.bases?.[key] === "number" ? d.bases[key] - refVal : undefined;
      const ivVal = pk.ivs?.[ivKey];
      const stVal = pk.stats?.[key];
      if (typeof baseVal === "number") {
        sumBase += baseVal;
        hasBase = true;
      }
      sumRef += refVal;
      if (typeof ivVal === "number") sumIv += ivVal;
      if (typeof stVal === "number") sumStat += stVal;
      if (hasRefino) {
        lines.push(`| ${label} | ${baseVal ?? "—"} | ${refVal ? `+${refVal}` : "0"} | ${ivVal ?? "—"} | ${stVal != null ? fmtInt(stVal) : "—"} |`);
      } else {
        lines.push(`| ${label} | ${baseVal ?? "—"} | ${ivVal ?? "—"} | ${stVal != null ? fmtInt(stVal) : "—"} |`);
      }
    }
    if (hasRefino) {
      lines.push(`| Total | ${hasBase ? sumBase : "—"} | ${sumRef ? `+${sumRef}` : "0"} | ${sumIv} | ${fmtInt(sumStat)} |`);
    } else {
      lines.push(`| Total | ${hasBase ? sumBase : "—"} | ${sumIv} | ${fmtInt(sumStat)} |`);
    }

    lines.push("", "## TMs e Z-Move", "");
    lines.push(`- Z-Move: ${pk.tmElemental ? pk.tmElemental : L("nenhum (sem TM elemental)", "none (no elemental TM)", "ninguno (sin TM elemental)")}`);
    lines.push(`- TM AoE: ${simNao(pk.tmAoe)}`);

    if (d.calc?.finais?.length) {
      lines.push("", L("## Evoluções finais", "## Final evolutions", "## Evoluciones finales"), "");
      for (const f of d.calc.finais) {
        const fx = bandLabel(f.faixa, f.nota);
        const mk = f.mercado ? L(" · aceito no mercado", " · accepted on the market", " · aceptado en el mercado") : "";
        lines.push(L(`- ${f.name}: nota ${f.nota} (${fx})${mk}`, `- ${f.name}: score ${f.nota} (${fx})${mk}`, `- ${f.name}: nota ${f.nota} (${fx})${mk}`));
      }
    }
  }

  if (sp?.attacks?.length) {
    lines.push("", L("## Golpes da espécie", "## Species moves", "## Ataques de la especie"), "");
    for (const a of sp.attacks) {
      const cd = fmtDec(a.cooldownMs / 1000, 1);
      lines.push(
        L(
          `- ${a.name} (${a.type}, ${a.category}, Poder ${a.power}, CD ${cd}s)`,
          `- ${a.name} (${a.type}, ${a.category}, Power ${a.power}, CD ${cd}s)`,
          `- ${a.name} (${a.type}, ${a.category}, Poder ${a.power}, CD ${cd}s)`,
        ),
      );
    }
  }

  if (d.listing) {
    lines.push("", L("## Anúncio no Mercado", "## Market listing", "## Anuncio en el Mercado"), "");
    const price = `${fmtInt(d.listing.price)} ${d.listing.currency === "orb" ? tr(m.gemas) : tr(m.gold)}`;
    lines.push(L(`- Preço: ${price} (anúncio #${d.listing.id})`, `- Price: ${price} (listing #${d.listing.id})`, `- Precio: ${price} (anuncio #${d.listing.id})`));
  }

  lines.push(
    "",
    L("## Como o jogo calcula", "## How the game calculates", "## Cómo calcula el juego"),
    "",
    L(
      "- Stat = (base + refino + 2 × IV) × (nível ÷ 100) × qualidade^expoente × potência × shiny × lendário",
      "- Stat = (base + refine + 2 × IV) × (level ÷ 100) × quality^exponent × potency × shiny × legendary",
      "- Stat = (base + refino + 2 × IV) × (nivel ÷ 100) × calidad^exponente × potencia × shiny × legendario",
    ),
    L(
      "- Expoente da qualidade: 0.95 no HP e no SPD; 0.8 no ATK, DEF, SP.ATK e SP.DEF",
      "- Quality exponent: 0.95 for HP and SPD; 0.8 for ATK, DEF, SP.ATK and SP.DEF",
      "- Exponente de la calidad: 0.95 en HP y SPD; 0.8 en ATK, DEF, SP.ATK y SP.DEF",
    ),
    L(
      "- Potência: P1 ×1 · P2 ×1.05 · P3 ×1.1 · P4 ×1.25 · P5 ×2",
      "- Potency: P1 ×1 · P2 ×1.05 · P3 ×1.1 · P4 ×1.25 · P5 ×2",
      "- Potencia: P1 ×1 · P2 ×1.05 · P3 ×1.1 · P4 ×1.25 · P5 ×2",
    ),
    L("- Shiny: ×3 em todos os stats", "- Shiny: ×3 to all stats", "- Shiny: ×3 en todos los stats"),
    L(
      "- Lendário ou Mítico: ×4 em todos os stats (vale pela espécie)",
      "- Legendary or Mythical: ×4 to all stats (by species)",
      "- Legendario o Mítico: ×4 en todos los stats (según la especie)",
    ),
    L(
      "- IV: de 1 a 32 em cada stat (6 a 192 somados) · Qualidade: de 0.8 a 1.8",
      "- IV: 1 to 32 per stat (6 to 192 total) · Quality: 0.8 to 1.8",
      "- IV: de 1 a 32 en cada stat (6 a 192 sumados) · Calidad: de 0.8 a 1.8",
    ),
    L(
      "- O refino é o \"+N\" comprado com pedras: soma na base, antes do IV e de todo multiplicador.",
      "- Refine is the \"+N\" bought with stones: it adds to the base, before IV and every multiplier.",
      "- El refino es el \"+N\" comprado con piedras: se suma a la base, antes del IV y de todo multiplicador.",
    ),
    L(
      "- A Nota da Calculadora vai de 0 a 10 DENTRO da espécie: 0 é o pior nascimento possível dela, 10 é P5 + shiny + IV máximo. Evoluir nunca baixa a nota. Lendário não tem nota.",
      "- The Calculator score goes from 0 to 10 WITHIN the species: 0 is its worst possible birth, 10 is P5 + shiny + max IV. Evolving never lowers the score. Legendaries have no score.",
      "- La Nota de la Calculadora va de 0 a 10 DENTRO de la especie: 0 es el peor nacimiento posible, 10 es P5 + shiny + IV máximo. Evolucionar nunca baja la nota. Los legendarios no tienen nota.",
    ),
  );

  return lines.join("\n");
}

export function PokemonSheet({ source, onClose }: { source: SheetSource; onClose: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<"pokemon" | "calc" | "species">("pokemon");
  const [data, setData] = useState<PokemonSheetPayload | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);

  const copyChatGpt = async () => {
    if (!data) return;
    const text = formatForChatGpt(data);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt(t(m.copiePrompt), text);
    }
  };

  useEffect(() => {
    let live = true;
    setData(null);
    setErr("");
    loadSheet(source).then((d) => live && setData(d)).catch((e) => live && setErr(e instanceof Error ? e.message : tr(m.falhaAbrir)));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(source)]);

  useScrollLock();
  useEscape(onClose);

  const tabs = [["pokemon", "Pokémon"], ["species", t(m.tabEspecie)], ...(data?.calc ? [["calc", t(m.tabCalc)] as const] : [])] as const;
  return (
    <motion.div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} role="presentation">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t(m.fichaPokemon)}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE }}
        onClick={(e) => e.stopPropagation()}
        className="dialog flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-b-none sm:rounded-b-card"
      >
        <header className="flex items-center justify-between gap-2 border-b border-line px-3 py-3 sm:px-5">
          <div role="tablist" className="flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none]">
            {tabs.map(([id, label]) => (
              <button key={id} role="tab" aria-selected={tab === id} className="btn shrink-0" data-active={tab === id} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {data && (
              <Tooltip label={copied ? t(m.copiado) : t(m.copiarTitle)}>
                <button
                  type="button"
                  className="btn shrink-0 px-2 sm:px-3.5"
                  onClick={() => void copyChatGpt()}
                  aria-label={copied ? t(m.copiado) : t(m.copiarGpt)}
                >
                  {copied ? <Check className="size-3.5 text-success" aria-hidden /> : <Copy className="size-3.5 text-mute" aria-hidden />}
                  <span className="hidden whitespace-nowrap sm:inline">{copied ? t(m.copiado) : t(m.copiarGpt)}</span>
                </button>
              </Tooltip>
            )}
            <button type="button" className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg" onClick={onClose} aria-label={t(m.fecharFicha)}><X className="size-[18px]" aria-hidden /></button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {!data && !err && <div className="flex justify-center py-16 text-mute"><Loader2 className="size-6 animate-spin" aria-label={t(m.carregando)} /></div>}
          {err && <p className="py-10 text-center text-danger" role="alert">{err}</p>}
          {data && (
            <SheetBoundary key={`${tab}-${data.pokemon?.id}`}>
              {tab === "pokemon" ? <PokemonTab d={data} /> : tab === "calc" && data.calc ? <CalcTab d={data} calc={data.calc} /> : <SpeciesTab d={data} />}
            </SheetBoundary>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
