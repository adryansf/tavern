import { Check, Crosshair, Lock, Skull, Star, Timer } from "lucide-react";
import { memo } from "react";
import { PokemonSprite } from "@/components/Sprites";
import type { Creature, Hunt } from "@/lib/actions";
import { msgs, useLocale, useT } from "@/lib/i18n";
import { TYPE_COLOR, TYPE_NAME } from "@/lib/typeChart";
import { fmtDec, fmtInt } from "@/lib/utils";

const m = msgs({
  umHit: { pt: "Um golpe do selvagem pode tirar todo o HP do Pokémon", en: "One hit from the wild Pokémon can take all of your Pokémon's HP", es: "Un golpe del salvaje puede quitarle todo el HP al Pokémon" },
  umHitCurto: { pt: "1 hit", en: "1 hit", es: "1 hit" },
  mortesHora: { pt: "Mortes por hora estimadas", en: "Estimated faints per hour", es: "Desmayos por hora estimados" },
  piorGolpe: { pt: "O pior golpe do selvagem tira ~{pct}% do HP", en: "The wild Pokémon's worst hit takes ~{pct}% HP", es: "El peor golpe del salvaje quita ~{pct}% del HP" },
  segura: { pt: "Segura: o pior golpe do selvagem tira ~{pct}% do HP", en: "Safe: the wild Pokémon's worst hit takes ~{pct}% HP", es: "Segura: el peor golpe del salvaje quita ~{pct}% del HP" },
  cacando: { pt: "Caçando", en: "Hunting", es: "Cazando" },
  naFila: { pt: "Na fila", en: "Queued", es: "En cola" },
  libera: { pt: "Libera no nível {n}", en: "Unlocks at level {n}", es: "Se desbloquea en el nivel {n}" },
  trancada: { pt: "Trancada", en: "Locked", es: "Bloqueada" },
  mandarCacar: { pt: "Mandar a conta caçar em {nome}", en: "Send the account to hunt in {nome}", es: "Mandar la cuenta a cazar en {nome}" },
  precisaOnline: { pt: "A conta precisa estar online", en: "The account needs to be online", es: "La cuenta tiene que estar en línea" },
  offlineCurto: { pt: "Offline", en: "Offline", es: "Offline" },
  cacar: { pt: "Caçar", en: "Hunt", es: "Cazar" },
  posicao: { pt: "Posição {n}", en: "Rank {n}", es: "Posición {n}" },
  nv: { pt: "Nv {n}", en: "Lv {n}", es: "Nv {n}" },
  topTitle: {
    pt: "Nº {n} entre as hunts que mais rendem para o Pokémon equipado",
    en: "No. {n} among the most rewarding hunts for the equipped Pokémon",
    es: "N.º {n} entre las hunts que más rinden para el Pokémon equipado",
  },
  top: { pt: "Top {n}", en: "Top {n}", es: "Top {n}" },
  especies: { pt: "{n} espécie(s)", en: "{n} species", es: "{n} especie(s)" },
});

export function TypeChip({ type, mult }: { type: string; mult?: number }) {
  const loc = useLocale();
  const t = useT();
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-none text-white/95"
      style={{ background: TYPE_COLOR[type] ?? "#555" }}
    >
      {TYPE_NAME[type] ? t(TYPE_NAME[type]) : type.charAt(0) + type.slice(1).toLowerCase()}
      {mult !== undefined && <span className="tnum font-bold opacity-90">×{mult === 0 ? "0" : mult.toLocaleString(loc)}</span>}
    </span>
  );
}

export const typesOf = (h: Hunt, creatures: Record<string, Creature> | null) => {
  const set = new Set<string>();
  for (const e of h.especies) for (const t of creatures?.[String(e.pokeId)]?.t ?? []) set.add(t);
  return [...set];
};

/** O que a calculadora diz de uma hunt para o Pokémon equipado (a linha ganha posição, rendimento e risco). */
export interface HuntCalc {
  rank: number;
  /** O número grande da direita (ex.: "71,5M") e a unidade embaixo (ex.: "XP/h"). */
  main: string;
  unit: string;
  /** Linha de apoio (ex.: "495 abates/h · Gold 1,3M/h"). */
  sub: string;
  /** "one" = um golpe do selvagem pode matar; número = mortes por hora estimadas (só avisa a partir de 0,5). */
  risk?: "one" | number | null;
  /** Fração do HP tirada pelo pior golpe do selvagem (0..1+). */
  hitPct?: number | null;
}

function Risk({ risk, hitPct }: { risk: HuntCalc["risk"]; hitPct?: number | null }) {
  const t = useT();
  if (risk === "one")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-medium leading-none text-danger" title={t(m.umHit)}>
        <Skull className="size-3" aria-hidden /> {t(m.umHitCurto)}
      </span>
    );
  if (typeof risk === "number" && risk >= 0.5)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-medium leading-none text-danger" title={t(m.mortesHora)}>
        <Skull className="size-3" aria-hidden /> ~{fmtDec(risk, 1)}/h
      </span>
    );
  if (typeof hitPct === "number" && Number.isFinite(hitPct) && hitPct > 0) {
    const pct = Math.round(hitPct * 100);
    if (pct >= 50) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 px-2 py-0.5 text-[11px] font-medium leading-none text-warning" title={t(m.piorGolpe, { pct })}>
          ⚠ {pct}% HP
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium leading-none text-success" title={t(m.segura, { pct })}>
        ✓ {pct}% HP
      </span>
    );
  }
  return null;
}

/** Uma área do mapa (sprite, nome, nível, tipos e o botão de caçar). Com `calc`, mostra também o rendimento estimado. */
export const HuntRow = memo(function HuntRow({
  h,
  creatures,
  level,
  current,
  queued,
  focused,
  canHunt,
  busy,
  primary = false,
  rank,
  calc,
  onFocus,
  onInspect,
  onHunt,
}: {
  h: Hunt;
  creatures: Record<string, Creature> | null;
  level: number;
  current: boolean;
  queued: boolean;
  focused: boolean;
  canHunt: boolean;
  busy: boolean;
  /** Só a hunt recomendada (#1) usa o botão dourado; as demais usam estilo secundário. */
  primary?: boolean;
  /** Posição (1 a 3) entre as melhores hunts para o Pokémon equipado. */
  rank?: number;
  calc?: HuntCalc;
  onFocus: (slug: string) => void;
  onInspect?: (slug: string) => void;
  onHunt: (h: Hunt) => void;
}) {
  const t = useT();
  // A cara da área é a espécie com mais pontos de spawn (como no jogo).
  const main = [...h.especies].sort((a, b) => b.pontos - a.pontos)[0];
  const lk = (main && creatures?.[String(main.pokeId)]?.lk) || h.looktype;
  const types = typesOf(h, creatures);
  const locked = h.nivel > level;

  const action = current ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
      <Check className="size-3.5" aria-hidden /> {t(m.cacando)}
    </span>
  ) : queued ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1.5 text-xs font-medium text-brand">
      <Timer className="size-3.5" aria-hidden /> {t(m.naFila)}
    </span>
  ) : locked ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-medium text-mute" title={t(m.libera, { n: fmtInt(h.nivel) })}>
      <Lock className="size-3.5" aria-hidden /> {t(m.trancada)}
    </span>
  ) : (
    <div className="flex shrink-0 flex-col items-end gap-0.5">
      <button
        type="button"
        className="btn shrink-0"
        data-active={primary || undefined}
        disabled={!canHunt || busy}
        title={canHunt ? t(m.mandarCacar, { nome: h.nome }) : t(m.precisaOnline)}
        onClick={(e) => {
          e.stopPropagation();
          onHunt(h);
        }}
      >
        <Crosshair className="size-4" aria-hidden /> {t(m.cacar)}
      </button>
      {!canHunt && <span className="text-[10px] text-mute">{t(m.offlineCurto)}</span>}
    </div>
  );

  return (
    <div
      onPointerEnter={(e) => e.pointerType === "mouse" && onFocus(h.slug)}
      onClick={() => {
        onFocus(h.slug);
        onInspect?.(h.slug);
      }}
      className={`tile flex cursor-pointer items-center gap-2.5 px-2 py-1.5 transition-colors duration-150 sm:gap-3 sm:px-3 ${
        current ? "!border-success/40 bg-success/5" : focused ? "!border-edge/60" : ""
      } ${locked ? "text-mute" : ""}`}
    >
      <span className="relative shrink-0">
        <span
          className={`flex size-11 items-center justify-center rounded-full bg-raised sm:size-12 ${locked ? "opacity-60 grayscale" : ""}`}
        >
          <PokemonSprite looktype={lk} size={40} />
        </span>
        {calc && (
          <span
            className={`tnum absolute -left-1 -top-1 grid size-5 place-items-center rounded-full text-[11px] font-bold leading-none ${calc.rank === 1 ? "bg-brand text-void" : "bg-raised text-fg ring-1 ring-tile"}`}
            aria-label={t(m.posicao, { n: calc.rank })}
          >
            {calc.rank}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className={`truncate text-[15px] font-semibold leading-tight sm:text-base ${locked ? "text-mute" : ""}`}>{h.nome}</span>
          <span className="tnum inline-flex items-center gap-1 rounded-full bg-raised px-2 py-0.5 text-[11px] font-medium leading-none text-mute">
            {locked && <Lock className="size-2.5" aria-hidden />}
            {t(m.nv, { n: fmtInt(h.nivel) })}
          </span>
          {rank && !calc ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-medium leading-none text-brand" title={t(m.topTitle, { n: rank })}>
              <Star className="size-2.5 fill-brand" aria-hidden /> {t(m.top, { n: rank })}
            </span>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1">
          {types.length ? types.map((ty) => <span key={ty} className={locked ? "opacity-50 grayscale" : ""}><TypeChip type={ty} /></span>) : <span className="text-xs text-mute">{t(m.especies, { n: h.especies.length })}</span>}
          {calc && <Risk risk={calc.risk} hitPct={calc.hitPct} />}
        </div>
        {calc && <p className="tnum mt-1 text-xs text-mute">{calc.sub}</p>}
      </div>
      {calc ? (
        <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-4">
          <div className="text-right">
            <p className="tnum font-display text-lg font-bold leading-none text-fg">{calc.main}</p>
            <p className="mt-1 text-[11px] leading-none text-mute">{calc.unit}</p>
          </div>
          {action}
        </div>
      ) : (
        action
      )}
    </div>
  );
});
