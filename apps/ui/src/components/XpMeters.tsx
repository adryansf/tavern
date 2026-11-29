import { animate, AnimatePresence, motion, useAnimationControls, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { ArrowUp, Flag } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatedNumber } from "@/components/ui";
import { useHistory } from "@/lib/telemetry";
import type { XpBar } from "@/lib/types";
import { fmtShort } from "@/lib/utils";
import { locale, msgs, tr, useT } from "@/lib/i18n";

const X = msgs({
  menos1: { pt: "< 1 min", en: "< 1 min", es: "< 1 min" },
  min: { pt: "~{n} min", en: "~{n} min", es: "~{n} min" },
  horas: { pt: "~{h} h{m}", en: "~{h} h{m}", es: "~{h} h{m}" },
  minSuf: { pt: " {n} min", en: " {n} min", es: " {n} min" },
  mais99: { pt: "mais de 99 dias", en: "over 99 days", es: "más de 99 días" },
  dias: { pt: "~{n} dias", en: "~{n} days", es: "~{n} días" },
  subiu: { pt: "Subiu de nível!", en: "Level up!", es: "¡Subió de nivel!" },
  sobeEm: {
    pt: (v: { eta: string }) => <>sobe em <b className="font-semibold text-fg">{v.eta}</b></>,
    en: (v: { eta: string }) => <>levels up in <b className="font-semibold text-fg">{v.eta}</b></>,
    es: (v: { eta: string }) => <>sube en <b className="font-semibold text-fg">{v.eta}</b></>,
  },
  faltamSuf: {
    pt: (v: { falta: React.ReactNode }) => <> · faltam {v.falta}</>,
    en: (v: { falta: React.ReactNode }) => <> · {v.falta} to go</>,
    es: (v: { falta: React.ReactNode }) => <> · faltan {v.falta}</>,
  },
  faltam: {
    pt: (v: { falta: React.ReactNode }) => <>faltam {v.falta}</>,
    en: (v: { falta: React.ReactNode }) => <>{v.falta} to go</>,
    es: (v: { falta: React.ReactNode }) => <>faltan {v.falta}</>,
  },
  nv: { pt: "Nv. {n}", en: "Lv. {n}", es: "Nv. {n}" },
  aguardando: { pt: "Aguardando o XP desta conta…", en: "Waiting for this account's XP…", es: "Esperando el XP de esta cuenta…" },
  anelAria: {
    pt: "Anel de fora: XP do treinador. Anel de dentro: XP do Pokémon.",
    en: "Outer ring: trainer XP. Inner ring: Pokémon XP.",
    es: "Anillo exterior: XP del entrenador. Anillo interior: XP del Pokémon.",
  },
  treinador: { pt: "Treinador", en: "Trainer", es: "Entrenador" },
  faltamTxt: { pt: "faltam {n}", en: "{n} to go", es: "faltan {n}" },
  sobeCurto: { pt: "sobe ", en: "up ", es: "sube " },
  emEta: { pt: "em {eta}", en: "in {eta}", es: "en {eta}" },
  semDados: { pt: "sem dados", en: "no data", es: "sin datos" },
});

/** Treinador em rosa, Pokémon em azul: além da cor, cada barra diz de quem é. */
export const XP_TRAINER = "rgb(var(--brand))"; // segue a cor de destaque escolhida em Aparência
export const XP_MON = "#6cb6ff";
const EASE = [0.22, 1, 0.36, 1] as const;

/** Quanto da barra do nível está cheio e quanto falta. Null quando o jogo não mandou os números. */
export function xpProgress(bar?: XpBar | null) {
  if (!bar || bar.atual == null || bar.nivel == null || bar.proximo == null || bar.proximo <= bar.nivel) return null;
  const span = bar.proximo - bar.nivel;
  const done = Math.max(0, Math.min(span, bar.atual - bar.nivel));
  return { pct: done / span, falta: Math.max(0, bar.proximo - bar.atual), done, span };
}

/** "~12 min", "~3 h 20 min", "~2 dias". */
export function etaLabel(hours: number): string {
  const min = hours * 60;
  if (!Number.isFinite(min) || min <= 0) return "";
  if (min < 1) return tr(X.menos1);
  if (min < 60) return tr(X.min, { n: Math.round(min) });
  if (min < 48 * 60) {
    const h = Math.floor(min / 60);
    const m = Math.round(min % 60);
    return tr(X.horas, { h, m: m ? tr(X.minSuf, { n: m }) : "" });
  }
  const d = Math.round(min / 1440);
  return d > 99 ? tr(X.mais99) : tr(X.dias, { n: d });
}

const pct = (v: number) => `${v >= 0.1 || v === 0 ? Math.floor(v * 100) : (Math.floor(v * 1000) / 10).toLocaleString(locale())}%`;

export interface XpTrack {
  /** Último ganho (some sozinho depois de uns segundos) ou, em `up`, a subida de nível. */
  ev: { key: number; gain: number; up: boolean } | null;
  /** XP por hora medido aqui, nos últimos ~90 s (null até haver amostra suficiente). */
  rate: number | null;
}

/** Acompanha o XP entre uma atualização e outra: avisa o ganho, a subida de nível e estima o ritmo. */
export function useXpTrack(atual: number | null | undefined, level: number | null | undefined): XpTrack {
  const [ev, setEv] = useState<XpTrack["ev"]>(null);
  const [rate, setRate] = useState<number | null>(null);
  const prev = useRef<{ x: number; lv: number | null } | null>(null);
  const samples = useRef<{ t: number; x: number }[]>([]);

  useEffect(() => {
    if (atual == null) return;
    const now = Date.now();
    const lv = level ?? null;
    const p = prev.current;
    if (p && lv === p.lv && atual > p.x) {
      // Ganhos seguidos somam num chip só (em vez de empilhar um chip novo a cada abate).
      const d = atual - p.x;
      setEv((cur) => ({ key: now, gain: cur && !cur.up ? cur.gain + d : d, up: false }));
    } else if (p && lv != null && p.lv != null && lv > p.lv) setEv({ key: now, gain: 0, up: true });
    const s = samples.current;
    if (p && lv !== p.lv) s.length = 0; // a barra recomeçou: a amostra antiga não vale
    prev.current = { x: atual, lv };
    s.push({ t: now, x: atual });
    while (s.length > 1 && now - s[0].t > 90_000) s.shift();
    const first = s[0];
    const last = s[s.length - 1];
    setRate(last.t - first.t >= 15_000 && last.x > first.x ? (last.x - first.x) / ((last.t - first.t) / 3_600_000) : null);
  }, [atual, level]);

  useEffect(() => {
    if (!ev) return;
    const id = window.setTimeout(() => setEv(null), 2800);
    return () => window.clearTimeout(id);
  }, [ev]);

  return { ev, rate };
}

/**
 * Chip do ganho recente. Fica um só na tela: entra subindo, o número vai contando para cima a cada novo ganho
 * e, passados uns segundos sem ganho, sai flutuando. "Subiu de nível" troca com ele em fade.
 * Só transform/opacity; o número roda por motion value (sem re-render por quadro).
 */
export function GainChip({ ev, color }: { ev: XpTrack["ev"]; color: string }) {
  const tl = useT();
  const reduce = useReducedMotion();
  const shift = reduce ? 0 : 6;
  return (
    <span className="relative inline-flex h-5 items-center" aria-live="polite">
      <AnimatePresence mode="wait" initial={false}>
        {ev && (
          <motion.span
            key={ev.up ? "up" : "gain"}
            initial={{ opacity: 0, y: shift, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -shift }}
            transition={{ duration: 0.28, ease: EASE }}
            className="tnum inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none text-void"
            style={{ background: color }}
          >
            {ev.up ? (
              <>
                <ArrowUp className="size-3" aria-hidden /> {tl(X.subiu)}
              </>
            ) : (
              <AnimatedNumber value={ev.gain} format={(n) => `+${fmtShort(n)}`} />
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/** Porcentagem que conta até o novo valor e dá um pulinho a cada ganho. Ao zerar (subiu de nível) troca direto. */
function Pct({ value, pulse, className, style }: { value: number; pulse?: number; className?: string; style?: React.CSSProperties }) {
  const mv = useMotionValue(value);
  const text = useTransform(mv, pct);
  const controls = useAnimationControls();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce || value < mv.get()) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { duration: 0.9, ease: EASE });
    return () => c.stop();
  }, [value, mv, reduce]);
  useEffect(() => {
    if (pulse && !reduce) void controls.start({ scale: [1, 1.14, 1], transition: { duration: 0.5, ease: EASE } });
  }, [pulse, controls, reduce]);
  return (
    <motion.span animate={controls} className={`tnum inline-block origin-right ${className ?? ""}`} style={style}>
      {text}
    </motion.span>
  );
}

/** Ritmo para a conta: o do jogo (treinador) quando existe; senão o medido aqui; enquanto não há medida, o estimado (`fallback`). */
const pace = (track: XpTrack, given?: number, fallback?: number) => (given && given > 0 ? given : track.rate ?? (fallback && fallback > 0 ? fallback : null));

export interface XpWho {
  level: number | null | undefined;
  bar: XpBar | null | undefined;
  /** XP por hora conhecido (treinador); se faltar, usa o medido aqui. */
  perHour?: number;
  /** Ritmo estimado para usar até haver medida (o Pokémon usa o do treinador nos primeiros segundos). */
  fallbackPerHour?: number;
  /** Nome do Pokémon (só no Pokémon). */
  name?: string | null;
}

/** Progresso, ritmo e previsão de um dos dois (treinador ou Pokémon). */
function useWho(w: XpWho) {
  const track = useXpTrack(w.bar?.atual, w.level);
  const p = xpProgress(w.bar);
  const r = pace(track, w.perHour, w.fallbackPerHour);
  return { track, p, eta: p && r ? etaLabel(p.falta / r) : "" };
}
type Who = ReturnType<typeof useWho>;

/** "sobe em ~42 min" (e, em telas maiores, quanto falta). Sem previsão, mostra só o que falta. Texto fixo, sem animação. */
function Remaining({ w, className = "" }: { w: Who; className?: string }) {
  const tl = useT();
  if (!w.p) return null;
  const falta = <b className="font-semibold text-fg">{fmtShort(w.p.falta)}</b>;
  return (
    <p className={`tnum whitespace-nowrap text-xs leading-snug text-mute ${className}`}>
      {w.eta ? (
        <>
          {tl(X.sobeEm, { eta: w.eta })}
          <span className="hidden sm:inline">{tl(X.faltamSuf, { falta })}</span>
        </>
      ) : (
        <>{tl(X.faltam, { falta })}</>
      )}
    </p>
  );
}

/** Quem é, nível, porcentagem grande com o ganho ao lado e, embaixo, quando sobe. */
function Legend({ label, level, w, color }: { label: string; level: number | null | undefined; w: Who; color: string }) {
  const tl = useT();
  return (
    <div className="min-w-0">
      <p className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold leading-tight">
        <span className="size-2 shrink-0 self-center rounded-full" style={{ background: color }} aria-hidden />
        <span className="truncate">{label}</span>
        {level != null && <span className="tnum shrink-0 text-xs font-semibold text-mute">{tl(X.nv, { n: fmtShort(level) })}</span>}
      </p>
      {w.p ? (
        <>
          <div className="mt-1 flex items-center justify-between gap-2">
            <Pct value={w.p.pct} pulse={w.track.ev?.key} className="font-display text-2xl font-bold leading-none" style={{ color }} />
            <GainChip ev={w.track.ev} color={color} />
          </div>
          <Remaining w={w} className="mt-1" />
        </>
      ) : (
        <p className="mt-1 text-xs text-mute">{tl(X.aguardando)}</p>
      )}
    </div>
  );
}

/** Medalhão: o Pokémon no centro; o anel de fora é o treinador (dourado), o de dentro é o Pokémon (azul). */
export function XpMedallion({ trainer, mon, sprite }: { trainer: XpWho; mon: XpWho; sprite: React.ReactNode }) {
  const tl = useT();
  const t = useWho(trainer);
  const m = useWho(mon);
  const reduce = useReducedMotion();
  const ring = (r: number, w: Who, color: string) => (
    <>
      <circle cx="60" cy="60" r={r} fill="none" stroke="rgb(var(--void))" strokeWidth="8" />
      <motion.circle
        cx="60"
        cy="60"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="8"
        strokeLinecap="round"
        initial={false}
        animate={{ pathLength: w.p ? Math.max(w.p.pct, 0.015) : 0 }}
        transition={reduce ? { duration: 0 } : { duration: 0.8, ease: EASE }}
      />
    </>
  );
  return (
    <div className="flex items-center gap-2.5 min-[360px]:gap-3 sm:gap-5">
      <div className="relative size-[92px] shrink-0 min-[360px]:size-[116px] sm:size-[144px]">
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={tl(X.anelAria)}>
          {ring(55, t, XP_TRAINER)}
          {ring(43, m, XP_MON)}
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="origin-center scale-100 sm:scale-[1.3]">{sprite}</span>
        </div>
      </div>
      <div className="min-w-0 flex-1 space-y-4">
        <Legend label={tl(X.treinador)} level={trainer.level} w={t} color={XP_TRAINER} />
        <Legend label={mon.name || "Pokémon"} level={mon.level} w={m} color={XP_MON} />
      </div>
    </div>
  );
}

/** Medidor vertical: enche de baixo para cima. */
function Gauge({ label, level, w, color }: { label: string; level: number | null | undefined; w: Who; color: string }) {
  const tl = useT();
  const reduce = useReducedMotion();
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <p className="max-w-full truncate text-sm font-bold leading-tight">{label}</p>
      <p className="tnum text-xs leading-tight text-mute">{level != null ? tl(X.nv, { n: fmtShort(level) }) : "—"}</p>
      <div className="mt-1 flex h-5 items-center">
        <GainChip ev={w.track.ev} color={color} />
      </div>
      <div
        className="relative h-32 w-7 overflow-hidden rounded-full bg-void sm:h-40 sm:w-8"
        role="progressbar"
        aria-label={`XP ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={w.p ? Math.round(w.p.pct * 100) : undefined}
      >
        <motion.div
          className="absolute inset-0 origin-bottom rounded-full"
          style={{ background: color }}
          initial={false}
          animate={{ scaleY: w.p ? Math.max(w.p.pct, 0.02) : 0 }}
          transition={reduce ? { duration: 0 } : { duration: 0.8, ease: EASE }}
        />
        {[25, 50, 75].map((t) => (
          <span key={t} className="absolute inset-x-0 h-px bg-void/60" style={{ bottom: `${t}%` }} aria-hidden />
        ))}
      </div>
      {w.p ? (
        <>
          <p className="mt-1.5 font-display text-lg font-bold leading-none"><Pct value={w.p.pct} pulse={w.track.ev?.key} style={{ color }} /></p>
          <p className="tnum mt-0.5 text-[11px] leading-tight text-mute">{tl(X.faltamTxt, { n: fmtShort(w.p.falta) })}</p>
          {w.eta && <p className="tnum whitespace-nowrap text-[11px] leading-tight text-mute"><span className="hidden sm:inline">{tl(X.sobeCurto)}</span>{tl(X.emEta, { eta: w.eta })}</p>}
        </>
      ) : (
        <p className="mt-1.5 text-[11px] text-mute">{tl(X.semDados)}</p>
      )}
    </div>
  );
}

/** Versus: treinador e Pokémon como dois medidores frente a frente; no meio, o ritmo e o que couber (children). */
export function XpVersus({ trainer, mon, children }: { trainer: XpWho; mon: XpWho; children: React.ReactNode }) {
  const tl = useT();
  const t = useWho(trainer);
  const m = useWho(mon);
  return (
    <div className="grid grid-cols-[minmax(0,66px)_minmax(0,1fr)_minmax(0,66px)] items-start gap-1.5 min-[360px]:grid-cols-[minmax(0,84px)_minmax(0,1fr)_minmax(0,84px)] min-[360px]:gap-2 sm:grid-cols-[minmax(0,110px)_minmax(0,1fr)_minmax(0,110px)] sm:gap-4">
      <Gauge label={tl(X.treinador)} level={trainer.level} w={t} color={XP_TRAINER} />
      <div className="min-w-0 self-center">{children}</div>
      <Gauge label={mon.name || "Pokémon"} level={mon.level} w={m} color={XP_MON} />
    </div>
  );
}

/** Uma raia da corrida: o "corredor" anda pela pista até a bandeira do próximo nível. */
function Lane({ label, level, w, color, runner }: { label: string; level: number | null | undefined; w: Who; color: string; runner: React.ReactNode }) {
  const tl = useT();
  const reduce = useReducedMotion();
  const pctV = w.p ? Math.max(w.p.pct, 0.012) : 0;
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="flex min-w-0 items-baseline gap-1.5 text-sm font-bold leading-tight">
          <span className="truncate">{label}</span>
          {level != null && <span className="tnum shrink-0 text-xs font-semibold text-mute">{tl(X.nv, { n: fmtShort(level) })}</span>}
        </p>
        <span className="flex shrink-0 items-center gap-2">
          <GainChip ev={w.track.ev} color={color} />
          {w.p && <Pct value={w.p.pct} pulse={w.track.ev?.key} className="font-display text-base font-bold" style={{ color }} />}
        </span>
      </div>
      <div
        className="relative mx-5 h-10"
        role="progressbar"
        aria-label={`XP ${label}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={w.p ? Math.round(w.p.pct * 100) : undefined}
      >
        <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-void">
          <motion.div
            className="h-full w-full origin-left rounded-full"
            style={{ background: color }}
            initial={false}
            animate={{ scaleX: pctV }}
            transition={reduce ? { duration: 0 } : { duration: 0.8, ease: EASE }}
          />
        </div>
        <Flag className="absolute -right-4 top-1/2 size-4 -translate-y-1/2 text-mute" aria-hidden />
        <motion.div
          className="absolute inset-y-0 left-0 w-full"
          initial={false}
          animate={{ x: `${(pctV - 1) * 100}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.8, ease: EASE }}
        >
          <span
            className="absolute right-0 top-1/2 flex size-9 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border bg-tile"
            style={{ borderColor: color }}
          >
            {runner}
          </span>
        </motion.div>
      </div>
      <Remaining w={w} className="-mt-0.5" />
    </div>
  );
}

/** Corrida: duas pistas, uma para o treinador e outra para o Pokémon; quem estiver mais à frente sobe primeiro. */
export function XpRace({ trainer, mon, trainerRunner, monRunner }: { trainer: XpWho; mon: XpWho; trainerRunner: React.ReactNode; monRunner: React.ReactNode }) {
  const tl = useT();
  const t = useWho(trainer);
  const m = useWho(mon);
  return (
    <div className="space-y-3">
      <Lane label={tl(X.treinador)} level={trainer.level} w={t} color={XP_TRAINER} runner={trainerRunner} />
      <Lane label={mon.name || "Pokémon"} level={mon.level} w={m} color={XP_MON} runner={monRunner} />
    </div>
  );
}

/** Mini gráfico do XP por hora nos últimos minutos (histórico que o painel já guarda). */
export function XpSpark({ id, color = "#5fd6a4" }: { id: string; color?: string }) {
  const history = useHistory();
  const { d, area } = useMemo(() => {
    const pts = history.slice(-90).map((h) => Number(h[`${id}:xp`]) || 0);
    if (pts.length < 2) return { d: "", area: "" };
    const max = Math.max(...pts, 1);
    const min = Math.min(...pts);
    const span = Math.max(max - min, max * 0.05, 1);
    const xy = pts.map((v, i) => [(i / (pts.length - 1)) * 100, 4 + (1 - (v - min) / span) * 32] as const);
    const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
    return { d: line, area: `${line} L100 40 L0 40 Z` };
  }, [history, id]);
  if (!d) return <div className="h-10" aria-hidden />;
  return (
    <svg viewBox="0 0 100 40" preserveAspectRatio="none" className="h-10 w-full" aria-hidden>
      <path d={area} fill={color} fillOpacity=".1" />
      <path d={d} fill="none" stroke={color} strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
