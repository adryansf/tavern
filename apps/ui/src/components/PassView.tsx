import { motion } from "framer-motion";
import { Check, Crown, Loader2, Lock, Timer, Trophy, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Reveal } from "@/components/ui";
import {
  clock,
  dayOf,
  dayStart,
  freeStatus,
  nextMilestone,
  PASS_ICON,
  PASSE_DIAS,
  PASSE_NIVEL_MIN,
  passApi,
  passState,
  prizeView,
  TRILHA,
  trackTotals,
  vipLeft,
  vipStatus,
  shortQty,
  type ClaimResult,
  type DayStatus,
  type PassState,
  type Prize,
  type Step,
  type Tier,
} from "@/lib/pass";
import { actions } from "@/lib/actions";
import { serverNow, useAccountIds, useAccountsMap } from "@/lib/telemetry";
import type { AccountSnapshot } from "@/lib/types";
import { msgs, useLocale, useT, type StrMsg } from "@/lib/i18n";

const m = msgs({
  gratis: { pt: "grátis", en: "free", es: "gratis" },
  resgatado: { pt: "Resgatado.", en: "Claimed.", es: "Reclamado." },
  perdido: { pt: "Perdido.", en: "Missed.", es: "Perdido." },
  disponivelHoje: { pt: "Disponível hoje.", en: "Available today.", es: "Disponible hoy." },
  bloqueadoP: { pt: "Bloqueado.", en: "Locked.", es: "Bloqueado." },
  dayAria: { pt: "Dia {dia}, {trilha}: {names}. {st}", en: "Day {dia}, {trilha}: {names}. {st}", es: "Día {dia}, {trilha}: {names}. {st}" },
  nodeTitle: { pt: "Dia {dia} · {tier}{bau}", en: "Day {dia} · {tier}{bau}", es: "Día {dia} · {tier}{bau}" },
  bau: { pt: " · baú", en: " · chest", es: " · cofre" },
  hoje: { pt: "Hoje", en: "Today", es: "Hoy" },
  gratisH: { pt: "Grátis", en: "Free", es: "Gratis" },
  ativo: { pt: "Ativo", en: "Active", es: "Activo" },
  bloqueado: { pt: "Bloqueado", en: "Locked", es: "Bloqueado" },
  diasResgatados: { pt: "{n} de {total} dias resgatados", en: "{n} of {total} days claimed", es: "{n} de {total} días reclamados" },
  dia: { pt: "Dia {d}", en: "Day {d}", es: "Día {d}" },
  liberaNivel: { pt: "Libera no nível {n}", en: "Unlocks at level {n}", es: "Se desbloquea en el nivel {n}" },
  contaOffline: { pt: "Conta offline", en: "Account offline", es: "Cuenta offline" },
  resgatando: { pt: "Resgatando…", en: "Claiming…", es: "Reclamando…" },
  resgatarDia: { pt: "Resgatar o dia {n}", en: "Claim day {n}", es: "Reclamar el día {n}" },
  resgatarPremium: { pt: "Resgatar o premium do dia {n}", en: "Claim day {n} premium", es: "Reclamar el premium del día {n}" },
  diaEm: {
    pt: (v: { d: number; t: string }) => <>Dia {v.d} em <b className="tnum text-fg">{v.t}</b></>,
    en: (v: { d: number; t: string }) => <>Day {v.d} in <b className="tnum text-fg">{v.t}</b></>,
    es: (v: { d: number; t: string }) => <>Día {v.d} en <b className="tnum text-fg">{v.t}</b></>,
  },
  diaDeHoje: { pt: "Dia de hoje", en: "Today", es: "Día de hoy" },
  diaDe: { pt: "Dia {d} de {total}", en: "Day {d} of {total}", es: "Día {d} de {total}" },
  diaLabel: { pt: "Dia", en: "Day", es: "Día" },
  deTotal: { pt: "de {total}", en: "of {total}", es: "de {total}" },
  feitosDias: {
    pt: (v: { n: number; total: number }) => <><span className="tnum">{v.n}</span> de {v.total} dias</>,
    en: (v: { n: number; total: number }) => <><span className="tnum">{v.n}</span> of {v.total} days</>,
    es: (v: { n: number; total: number }) => <><span className="tnum">{v.n}</span> de {v.total} días</>,
  },
  zera: {
    pt: (v: { t: string }) => <>A sequência zera em <b className="tnum text-fg">{v.t}</b></>,
    en: (v: { t: string }) => <>The streak resets in <b className="tnum text-fg">{v.t}</b></>,
    es: (v: { t: string }) => <>La racha se reinicia en <b className="tnum text-fg">{v.t}</b></>,
  },
  viraMeiaNoite: {
    pt: "O dia vira à meia-noite de Brasília.",
    en: "The day resets at midnight Brasília time.",
    es: "El día cambia a la medianoche de Brasilia.",
  },
  diasSeguidos: { pt: "Dias seguidos resgatados", en: "Days claimed in a row", es: "Días seguidos reclamados" },
  sequencia: { pt: "🔥 Sequência de {n}", en: "🔥 {n}-day streak", es: "🔥 Racha de {n}" },
  proxBau: { pt: "Próximo baú: dia {d}", en: "Next chest: day {d}", es: "Próximo cofre: día {d}" },
  diaHoje: { pt: "Dia {d} hoje", en: "Day {d} today", es: "Día {d} hoy" },
  diaAmanha: { pt: "Dia {d} amanhã", en: "Day {d} tomorrow", es: "Día {d} mañana" },
  diaEmDias: { pt: "Dia {d} em {n} dias", en: "Day {d} in {n} days", es: "Día {d} en {n} días" },
  tempoPremium: { pt: "Tempo restante do Passe Premium", en: "Premium Pass time left", es: "Tiempo restante del Pase Premium" },
  premiumFaltam: { pt: "Premium: faltam {t}", en: "Premium: {t} left", es: "Premium: quedan {t}" },
  ciclos: { pt: "Ciclos de 30 dias completos", en: "Completed 30-day cycles", es: "Ciclos de 30 días completos" },
  resgatesTotal: {
    pt: (v: { n: number; s: string }) => `🏅 ${v.s} ${v.n === 1 ? "resgate" : "resgates"} no total`,
    en: (v: { n: number; s: string }) => `🏅 ${v.s} ${v.n === 1 ? "claim" : "claims"} in total`,
    es: (v: { n: number; s: string }) => `🏅 ${v.s} ${v.n === 1 ? "reclamo" : "reclamos"} en total`,
  },
  passePremium: { pt: "Passe Premium", en: "Premium Pass", es: "Pase Premium" },
  passePremiumH: { pt: "Passe premium", en: "Premium pass", es: "Pase premium" },
  ativoFaltam: { pt: "Ativo · faltam {t}", en: "Active · {t} left", es: "Activo · quedan {t}" },
  hBoosts: {
    pt: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> h de boosts</>,
    en: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> h of boosts</>,
    es: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> h de boosts</>,
  },
  deCoins: {
    pt: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> de Coins</>,
    en: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> Coins</>,
    es: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> de Coins</>,
  },
  beastBalls: {
    pt: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> Beast Balls</>,
    en: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> Beast Balls</>,
    es: (v: { n: string }) => <><b className="tnum text-fg">{v.n}</b> Beast Balls</>,
  },
  diasVip: {
    pt: (v: { n: number }) => <><b className="tnum text-fg">{v.n}</b> dias de VIP</>,
    en: (v: { n: number }) => <><b className="tnum text-fg">{v.n}</b> days of VIP</>,
    es: (v: { n: number }) => <><b className="tnum text-fg">{v.n}</b> días de VIP</>,
  },
  premiumSaem: {
    pt: "Os prêmios premium do dia saem junto com o resgate.",
    en: "The day's premium rewards come with the claim.",
    es: "Los premios premium del día salen junto con el reclamo.",
  },
  comprePasse: {
    pt: "Para liberar a trilha premium, compre o passe dentro do jogo (50 diamantes). O painel só resgata o dia.",
    en: "To unlock the premium track, buy the pass in the game (50 diamonds). The dashboard only claims the day.",
    es: "Para desbloquear la ruta premium, compra el pase dentro del juego (50 diamantes). El panel solo reclama el día.",
  },
  resgatou: { pt: "{nick} resgatou o dia {n}.", en: "{nick} claimed day {n}.", es: "{nick} reclamó el día {n}." },
  naoConfirmou: {
    pt: "O jogo não confirmou o resgate de {nick}. Tente de novo em alguns segundos.",
    en: "The game didn't confirm {nick}'s claim. Try again in a few seconds.",
    es: "El juego no confirmó el reclamo de {nick}. Inténtalo de nuevo en unos segundos.",
  },
  naoFoi: { pt: "Não foi possível resgatar.", en: "Couldn't claim.", es: "No se pudo reclamar." },
  resgatadoEm: { pt: "Resgatado em {n} de {total} contas.", en: "Claimed on {n} of {total} accounts.", es: "Reclamado en {n} de {total} cuentas." },
  conectando: {
    pt: "Conectando às contas… Assim que a primeira responder, ela aparece aqui.",
    en: "Connecting to accounts… As soon as the first one responds, it shows up here.",
    es: "Conectando a las cuentas… En cuanto la primera responda, aparecerá aquí.",
  },
  contaPasse: { pt: "Conta do passe", en: "Pass account", es: "Cuenta del pase" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  temDia: { pt: "Tem o dia para resgatar", en: "Has the day to claim", es: "Tiene el día para reclamar" },
  resgatar: { pt: "resgatar", en: "claim", es: "reclamar" },
  autoOn: { pt: "Auto-resgate do Passe ativado para {nick}!", en: "Pass auto-claim turned on for {nick}!", es: "¡Autorreclamo del Pase activado para {nick}!" },
  autoOff: { pt: "Auto-resgate do Passe desativado para {nick}.", en: "Pass auto-claim turned off for {nick}.", es: "Autorreclamo del Pase desactivado para {nick}." },
  autoErro: { pt: "Erro ao alterar auto-resgate", en: "Error changing auto-claim", es: "Error al cambiar el autorreclamo" },
  autoTitle: {
    pt: "Quando ligado, o bot resgata automaticamente o dia do Passe de Batalha para esta conta",
    en: "When on, the bot automatically claims the Battle Pass day for this account",
    es: "Cuando está activado, el bot reclama automáticamente el día del Pase de Batalla para esta cuenta",
  },
  autoBtn: { pt: "Auto-resgatar passe", en: "Auto-claim pass", es: "Autorreclamar pase" },
  resgatarEm: { pt: "Resgatar em {n} contas", en: "Claim on {n} accounts", es: "Reclamar en {n} cuentas" },
  premiosResgatados: { pt: "Prêmios resgatados", en: "Claimed rewards", es: "Premios reclamados" },
  premiosDia: { pt: "Prêmios do dia {n} · {nick}", en: "Day {n} rewards · {nick}", es: "Premios del día {n} · {nick}" },
  perdeuDia: {
    pt: "Esta conta perdeu um dia e a trilha voltou ao dia 1. Volte todo dia para chegar ao dia {total}!",
    en: "This account missed a day and the track went back to day 1. Come back every day to reach day {total}!",
    es: "Esta cuenta perdió un día y la ruta volvió al día 1. ¡Vuelve todos los días para llegar al día {total}!",
  },
});

const EASE = [0.22, 1, 0.36, 1] as const;

/** Cor de cada raridade do dia (aro fino do número do dia e da medalha). */
const TIER: Record<Tier, { color: string; label: StrMsg }> = {
  comum: { color: "#5a6178", label: { pt: "Comum", en: "Common", es: "Común" } },
  incomum: { color: "#4f9a5b", label: { pt: "Incomum", en: "Uncommon", es: "Poco común" } },
  rara: { color: "#4a8fd0", label: { pt: "Rara", en: "Rare", es: "Rara" } },
  mitica: { color: "#b05ad6", label: { pt: "Mítica", en: "Mythic", es: "Mítica" } },
  lendaria: { color: "#ff8fb1", label: { pt: "Lendária", en: "Legendary", es: "Legendaria" } },
};

/** Relógio de 1 segundo (hora do servidor), para as contagens regressivas. */
function useNow(): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    const i = setInterval(() => setNow(serverNow()), 1000);
    return () => clearInterval(i);
  }, []);
  return now;
}

// ------------------------------------------------------------------ prêmios
function PrizeIcon({ p, size }: { p: Prize; size: number }) {
  useT(); // prizeView traduz por dentro: re-renderiza ao trocar o idioma
  const v = prizeView(p);
  return (
    <span className="flex min-w-0 flex-col items-center gap-0.5" title={v.name}>
      <img src={v.icon} alt="" width={size} height={size} loading="lazy" className="object-contain [image-rendering:pixelated]" style={{ width: size, height: size }} />
      <span className="tnum text-[10px] font-bold leading-none text-mute sm:text-[11px]">{v.short}</span>
    </span>
  );
}

function DayCard({ step, track, status, locked }: { step: Step; track: "free" | "vip"; status: DayStatus; locked: boolean }) {
  const prizes = step[track];
  const tier = TIER[step.tier];
  const vip = track === "vip";
  const done = status === "pego";
  const today = status === "hoje";
  const lost = status === "perdido";
  const t = useT();
  const names = prizes.map((p) => prizeView(p).name).join(", ");
  return (
    <div
      role="group"
      aria-label={t(m.dayAria, {
        dia: step.dia,
        trilha: vip ? "premium" : t(m.gratis),
        names,
        st: done ? t(m.resgatado) : lost ? t(m.perdido) : today ? t(m.disponivelHoje) : locked ? t(m.bloqueadoP) : "",
      })}
      title={t(tier.label)}
      className={`relative flex min-h-[3.75rem] flex-wrap items-center justify-center gap-x-2.5 gap-y-1 rounded-lg border px-1.5 py-1.5 transition-[opacity,background-color] duration-200 sm:px-3 ${
        today ? "border-brand/60 bg-brand/10" : done ? "border-transparent bg-success/[0.07]" : vip ? "border-transparent bg-[#b66bff]/[0.07]" : "border-transparent bg-tile"
      } ${lost ? "opacity-40 grayscale" : done ? "opacity-75" : locked ? "opacity-70" : ""}`}
    >
      {prizes.map((p, i) => (
        <PrizeIcon key={i} p={p} size={28} />
      ))}
      {done && (
        <span className="absolute right-1.5 top-1.5 text-success" aria-hidden>
          <Check className="size-3.5" strokeWidth={2.5} />
        </span>
      )}
      {lost && (
        <span className="absolute right-1.5 top-1.5 text-mute" aria-hidden>
          <X className="size-3.5" strokeWidth={2.5} />
        </span>
      )}
      {locked && !done && !lost && (
        <span className="absolute right-1.5 top-1.5 text-mute" aria-hidden>
          <Lock className="size-3" />
        </span>
      )}
    </div>
  );
}

function Node({ step, today }: { step: Step; today: boolean }) {
  const tier = TIER[step.tier];
  const t = useT();
  return (
    <div className="relative z-10 grid place-items-center">
      <span
        className={`grid size-8 place-items-center rounded-full border font-display text-sm font-bold tnum sm:size-9 ${today ? "border-brand bg-brand text-void" : "bg-surface text-fg"}`}
        style={today ? undefined : { borderColor: tier.color }}
        title={t(m.nodeTitle, { dia: step.dia, tier: t(tier.label), bau: step.bau ? t(m.bau) : "" })}
      >
        {step.dia}
      </span>
      {step.bau && (
        <span className="absolute -right-1.5 -top-1.5 text-[11px]" aria-hidden>
          {step.dia === PASSE_DIAS ? "🏆" : "⭐"}
        </span>
      )}
      {today && <span className="absolute -bottom-4 text-[10px] font-semibold leading-none text-brand">{t(m.hoje)}</span>}
    </div>
  );
}

function Trail({ st }: { st: PassState }) {
  const t = useT();
  return (
    <div>
      {/* Cabeçalho das colunas */}
      <div className="grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] sm:gap-x-3">
        <span className="flex items-center justify-center gap-2 py-1 text-sm font-semibold text-fg">
          <img src={PASS_ICON.free} alt="" width={28} height={19} className="shrink-0 [image-rendering:pixelated]" />
          {t(m.gratisH)}
        </span>
        <span aria-hidden />
        <span className="flex items-center justify-center gap-2 py-1 text-sm font-semibold text-[#c89bff]">
          <img src={PASS_ICON.vip} alt="" width={28} height={19} className="shrink-0 [image-rendering:pixelated]" />
          Premium
          {st.vipAtivo ? <Check className="size-3.5 text-success" aria-label={t(m.ativo)} /> : <Lock className="size-3.5 text-mute" aria-label={t(m.bloqueado)} />}
        </span>
      </div>

      {/* Trilha: coluna grátis, dia no meio, coluna premium */}
      <ol className="relative mt-3 space-y-2.5 before:absolute before:inset-y-2 before:left-1/2 before:w-px before:-translate-x-1/2 before:bg-line before:content-['']">
        {TRILHA.map((step) => {
          const fs = freeStatus(st, step.dia);
          const vs = vipStatus(st, step.dia);
          const isToday = step.dia === st.degrau;
          return (
            <li
              key={step.dia}
              className={`relative grid grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] items-center gap-x-1.5 sm:grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] sm:gap-x-3 ${isToday ? "pb-4" : ""}`}
            >
              <DayCard step={step} track="free" status={fs} locked={false} />
              <Node step={step} today={isToday} />
              <DayCard step={step} track="vip" status={vs} locked={!st.vipAtivo} />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ------------------------------------------------------------------ cabeçalho do dia
const MARCOS = [7, 14, 21, 28, 30];

/** Barra do ciclo: cinco marcos (os baús), a barra enche conforme os dias resgatados. */
function Milestones({ feitos }: { feitos: number }) {
  const t = useT();
  // posição de cada marco: 20% de espaço por baú; entre dois marcos a barra enche pelos dias
  const stops = [0, ...MARCOS];
  let pct = 0;
  for (let i = 1; i < stops.length; i++) {
    if (feitos >= stops[i]) pct = (i / MARCOS.length) * 100;
    else {
      pct = ((i - 1) / MARCOS.length) * 100 + ((feitos - stops[i - 1]) / (stops[i] - stops[i - 1])) * (100 / MARCOS.length);
      break;
    }
  }
  return (
    <div className="relative mx-3 h-8 sm:mx-4" role="img" aria-label={t(m.diasResgatados, { n: feitos, total: PASSE_DIAS })}>
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-tile" />
      <motion.div
        className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-brand"
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ duration: 0.6, ease: EASE }}
      />
      {MARCOS.map((d, i) => {
        const reached = feitos >= d;
        return (
          <span
            key={d}
            className={`absolute top-1/2 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border text-[11px] ${reached ? "border-brand bg-brand text-void" : "border-line bg-surface text-mute"}`}
            style={{ left: `${((i + 1) / MARCOS.length) * 100}%` }}
            title={t(m.dia, { d })}
          >
            {d === PASSE_DIAS ? <Trophy className="size-3.5" aria-hidden /> : "★"}
          </span>
        );
      })}
    </div>
  );
}

function Chip({ children, tone = "plain", title }: { children: React.ReactNode; tone?: "plain" | "gold" | "premium"; title?: string }) {
  const cls = tone === "gold" ? "bg-brand/10 text-brand" : tone === "premium" ? "bg-[#b66bff]/15 text-[#c89bff]" : "bg-tile text-fg";
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>
      {children}
    </span>
  );
}

function Header({ acc, st, now, busy, online, onClaim }: { acc: AccountSnapshot; st: PassState; now: number; busy: boolean; online: boolean; onClaim: () => void }) {
  const levelOk = acc.level >= PASSE_NIVEL_MIN;
  const step = TRILHA[st.degrau - 1];
  const next = nextMilestone(st);
  const nextDay = st.degrau >= PASSE_DIAS ? 1 : st.degrau + 1;
  const hoje = dayOf(now);
  const zeraEm = dayStart(st.jaPegouHoje ? hoje + 2 : hoje + 1);
  const hasStreak = st.jaPegouHoje || st.degrau > 1;
  const t = useT();

  let button: React.ReactNode;
  const base = "btn min-h-11 w-full sm:text-sm";
  const idle = `${base} bg-tile text-mute disabled:opacity-100`;
  if (!levelOk) button = <button disabled className={idle}>{t(m.liberaNivel, { n: PASSE_NIVEL_MIN })}</button>;
  else if (!online) button = <button disabled className={idle}>{t(m.contaOffline)}</button>;
  else if (busy) button = <button disabled data-active="true" className={`${base} disabled:opacity-70`}><Loader2 className="size-4 animate-spin" aria-hidden /> {t(m.resgatando)}</button>;
  else if (!st.jaPegouHoje)
    button = <button onClick={onClaim} data-active="true" className={base}>{t(m.resgatarDia, { n: st.degrau })}</button>;
  else if (st.vipPendenteHoje)
    button = <button onClick={onClaim} data-active="true" className={base}><Crown className="size-4" aria-hidden /> {t(m.resgatarPremium, { n: st.degrau })}</button>;
  else button = <button disabled className={idle}><Timer className="size-4" aria-hidden /> {t(m.diaEm, { d: nextDay, t: clock(st.viradaEm, now) })}</button>;

  return (
    <section className="card p-3 sm:p-4" aria-label={t(m.diaDeHoje)}>
      <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)] lg:grid-cols-[auto_minmax(0,1fr)_16rem] lg:items-center lg:gap-5">
        <div className="flex items-center gap-3 sm:contents">
          {/* Medalha do dia */}
          <div
            className="relative grid size-20 shrink-0 place-items-center rounded-full border bg-tile text-center sm:size-[5.5rem]"
            style={{ borderColor: TIER[step.tier].color }}
            title={t(TIER[step.tier].label)}
            aria-label={t(m.diaDe, { d: st.degrau, total: PASSE_DIAS })}
          >
            <span className="leading-none">
              <span className="block text-[11px] font-medium text-mute">{t(m.diaLabel)}</span>
              <span className="tnum block font-display text-3xl font-bold sm:text-4xl">{st.degrau}</span>
              <span className="block text-[11px] font-medium text-mute">{t(m.deTotal, { total: PASSE_DIAS })}</span>
            </span>
          </div>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:hidden">
            <HeaderChips st={st} next={next} hasStreak={hasStreak} now={now} />
          </div>
        </div>

        <div className="min-w-0 space-y-1.5">
          <div className="hidden flex-wrap items-center gap-1.5 sm:flex">
            <HeaderChips st={st} next={next} hasStreak={hasStreak} now={now} />
          </div>
          <Milestones feitos={st.feitos} />
          <p className="text-xs text-mute">
            {t(m.feitosDias, { n: st.feitos, total: PASSE_DIAS })}
          </p>
        </div>

        <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
          {button}
          <p className="text-center text-xs text-mute">
            {hasStreak && levelOk ? (
              t(m.zera, { t: clock(zeraEm, now) })
            ) : (
              t(m.viraMeiaNoite)
            )}
          </p>
        </div>
      </div>
    </section>
  );
}

function HeaderChips({ st, next, hasStreak, now }: { st: PassState; next: ReturnType<typeof nextMilestone>; hasStreak: boolean; now: number }) {
  const t = useT();
  const pt = new Intl.NumberFormat(useLocale());
  return (
    <>
      {hasStreak && <Chip tone="gold" title={t(m.diasSeguidos)}>{t(m.sequencia, { n: st.feitos })}</Chip>}
      {next && (
        <Chip tone="plain" title={t(m.proxBau, { d: next.dia })}>
          {next.dia === PASSE_DIAS ? "🏆" : "⭐"}{" "}
          {next.emDias === 0 ? t(m.diaHoje, { d: next.dia }) : next.emDias === 1 ? t(m.diaAmanha, { d: next.dia }) : t(m.diaEmDias, { d: next.dia, n: next.emDias })}
        </Chip>
      )}
      {st.vipAtivo && (
        <Chip tone="premium" title={t(m.tempoPremium)}>
          <Crown className="size-3" aria-hidden /> {t(m.premiumFaltam, { t: vipLeft(st.vipAte, now) })}
        </Chip>
      )}
      {st.ciclos > 0 && <Chip title={t(m.ciclos)}>🏆 ×{pt.format(st.ciclos)}</Chip>}
      {st.total > 0 && <Chip>{t(m.resgatesTotal, { n: st.total, s: pt.format(st.total) })}</Chip>}
    </>
  );
}

function PremiumCard({ st, now }: { st: PassState; now: number }) {
  const tot = trackTotals("vip");
  const t = useT();
  const pt = new Intl.NumberFormat(useLocale());
  return (
    <section className="card flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:p-4" aria-label={t(m.passePremium)}>
      {/* O sprite tem 28×19 px: escala inteira (3×) e sem suavização, senão fica borrado. */}
      <img src={PASS_ICON.vip} alt="" width={84} height={57} className="hidden shrink-0 [image-rendering:pixelated] sm:block" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="section-title">{t(m.passePremiumH)}</h3>
          {st.vipAtivo ? <Chip tone="premium">{t(m.ativoFaltam, { t: vipLeft(st.vipAte, now) })}</Chip> : <Chip><Lock className="size-3" aria-hidden /> {t(m.bloqueado)}</Chip>}
        </div>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-mute sm:text-sm">
          <span>{t(m.hBoosts, { n: pt.format(tot.boostHours) })}</span>
          <span>{t(m.deCoins, { n: shortQty(tot.coins) })}</span>
          <span>{t(m.beastBalls, { n: pt.format(tot.beast) })}</span>
          <span>{t(m.diasVip, { n: tot.vipDays })}</span>
        </p>
        <p className="text-xs text-mute">
          {st.vipAtivo ? t(m.premiumSaem) : t(m.comprePasse)}
        </p>
      </div>
    </section>
  );
}

// ------------------------------------------------------------------ tela
type Reward = { nick: string; claim: NonNullable<ClaimResult["claim"]> } | null;

export function PassView() {
  const tl = useT();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const now = useNow();
  const [picked, setPicked] = useState("");
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [reward, setReward] = useState<Reward>(null);

  const selected = ids.includes(picked) ? picked : (ids.find((i) => accounts[i]?.status === "online") ?? ids[0] ?? "");
  const acc = accounts[selected];
  const st = useMemo(() => passState(acc?.pass, now), [acc?.pass, now]);
  const online = acc?.status === "online";

  useEffect(() => {
    if (!msg?.ok && !reward) return;
    const t = setTimeout(() => {
      setMsg((m) => (m?.ok ? null : m));
      setReward(null);
    }, 9000);
    return () => clearTimeout(t);
  }, [msg, reward]);

  const claimOne = useCallback(async (id: string): Promise<boolean> => {
    setBusy((b) => ({ ...b, [id]: true }));
    try {
      const r = await passApi.claim(id);
      const nick = accounts[id]?.nick ?? id;
      if (r.confirmed && r.claim) {
        setReward({ nick, claim: r.claim });
        setMsg({ ok: true, text: tl(m.resgatou, { nick, n: r.claim.degrau }) });
        return true;
      }
      setMsg({ ok: false, text: tl(m.naoConfirmou, { nick }) });
      return false;
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : tl(m.naoFoi) });
      return false;
    } finally {
      setBusy((b) => ({ ...b, [id]: false }));
    }
  }, [accounts, tl]);

  // Contas que têm algo para resgatar agora (online, nível ok e o dia ainda não pego).
  const claimable = ids.filter((id) => {
    const a = accounts[id];
    if (!a || a.status !== "online" || a.level < PASSE_NIVEL_MIN) return false;
    const s = passState(a.pass, now);
    return !s.jaPegouHoje || s.vipPendenteHoje;
  });

  const claimAll = async () => {
    setMsg(null);
    const results = await Promise.all(claimable.map((id) => claimOne(id)));
    const n = results.filter(Boolean).length;
    if (claimable.length > 1) setMsg({ ok: n === claimable.length, text: tl(m.resgatadoEm, { n, total: claimable.length }) });
  };

  if (!ids.length) return <p className="card p-10 text-center text-mute">{tl(m.conectando)}</p>;
  if (!acc) return null;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Conta */}
      <div>
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={tl(m.contaPasse)}>
          <span className="label mr-1">{tl(m.conta)}</span>
          {ids.map((id) => {
            const a = accounts[id];
            const on = id === selected;
            const s = passState(a?.pass, now);
            const pending = a && a.status === "online" && a.level >= PASSE_NIVEL_MIN && (!s.jaPegouHoje || s.vipPendenteHoje);
            return (
              <button key={id} type="button" role="radio" aria-checked={on} className="btn" data-active={on} onClick={() => { setPicked(id); setMsg(null); setReward(null); }}>
                <span className={`size-2 rounded-full ${a?.status === "online" ? "bg-success" : "bg-mute"}`} aria-hidden />
                {a?.nick ?? id}
                {pending && <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none ${on ? "bg-void/15 text-void" : "bg-brand/15 text-brand"}`} title={tl(m.temDia)}>{tl(m.resgatar)}</span>}
              </button>
            );
          })}
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {acc?.automation && (
              <button
                type="button"
                disabled={busy[`auto:${selected}`]}
                onClick={async () => {
                  const next = !acc.automation?.autoPassClaim;
                  setBusy((b) => ({ ...b, [`auto:${selected}`]: true }));
                  try {
                    await actions.setAutomation(selected, { autoPassClaim: next });
                    setMsg({
                      ok: true,
                      text: next
                        ? tl(m.autoOn, { nick: acc.nick })
                        : tl(m.autoOff, { nick: acc.nick }),
                    });
                  } catch (e) {
                    setMsg({ ok: false, text: e instanceof Error ? e.message : tl(m.autoErro) });
                  } finally {
                    setBusy((b) => ({ ...b, [`auto:${selected}`]: false }));
                  }
                }}
                title={tl(m.autoTitle)}
                className={`btn ${
                  acc.automation.autoPassClaim
                    ? "border-transparent bg-success/10 text-success hover:border-transparent hover:bg-success/15"
                    : "text-mute hover:text-fg"
                }`}
              >
                <span className={`size-2 rounded-full ${acc.automation.autoPassClaim ? "bg-success" : "bg-mute"}`} aria-hidden />
                {tl(m.autoBtn)}
              </button>
            )}
            {claimable.length > 1 && (
              <button type="button" className="btn" disabled={Object.values(busy).some(Boolean)} onClick={() => void claimAll()}>
                {tl(m.resgatarEm, { n: claimable.length })}
              </button>
            )}
          </div>
        </div>
      </div>

      {msg && (
        <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`} role="status">
          {msg.text}
        </p>
      )}

      {reward && (
        <Reveal index={0}>
          <section className="card space-y-2 p-3" aria-label={tl(m.premiosResgatados)}>
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              <Check className="size-4 text-success" aria-hidden />
              {tl(m.premiosDia, { n: reward.claim.degrau, nick: reward.nick })}
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {reward.claim.premios.map((p, i) => (
                <span key={i} className="inline-flex items-center gap-1.5 text-xs">
                  <PrizeIcon p={p} size={28} />
                  {p.trilha === "vip" && <Crown className="size-3 text-[#c89bff]" aria-label="Premium" />}
                </span>
              ))}
            </div>
          </section>
        </Reveal>
      )}

      <Header acc={acc} st={st} now={now} busy={!!busy[selected]} online={online} onClaim={() => void claimOne(selected)} />

      {st.quebrou && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning" role="status">
          {tl(m.perdeuDia, { total: PASSE_DIAS })}
        </p>
      )}

      <PremiumCard st={st} now={now} />

      <div className="card p-2.5 sm:p-4">
        <Trail st={st} />
      </div>
    </div>
  );
}
