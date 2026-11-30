import { ChevronDown, ChevronLeft, ChevronRight, CircleHelp, Gem, Loader2, Trophy } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AbbrTip, Seg } from "@/components/market/shared";
import {
  BOOSTS,
  clockOf,
  countdown,
  DIAMOND_ICON,
  EGG_TIER_ORDER,
  EGGS,
  eggsOf,
  GEM_ICON,
  MEDAL_ICON,
  monthlyApi,
  MONTHLY_MIN_DAYS,
  MONTHLY_MIN_MATCHES,
  MONTHLY_REASON,
  monthName,
  prizeAt,
  rankLine,
  simulateBands,
  boostTime,
  TIER_EGGS,
  TOP_AWARDED,
  WEEKLY_PRIZES,
  type BoostKey,
  type Clock,
  type ClockKind,
  type Eggs,
  type MonthlyBand,
  type MonthlyTop,
  type WeeklyPrize,
} from "@/lib/pvpRewards";
import { PLACEMENT_MATCHES, rankIcon, rankLabel, TIER_COLOR, TIER_NAME, tierName, type PvpAccount } from "@/lib/pvp";
import { locale, msgs, tr, useT } from "@/lib/i18n";

const nfs: Record<string, Intl.NumberFormat> = {};
/** Números no idioma atual (quem desenha já re-renderiza ao trocar o idioma, via useT). */
const nf = { format: (n: number) => (nfs[locale()] ??= new Intl.NumberFormat(locale())).format(n) };
const VIOLET = "#b66bff";
const GOLD = "rgb(var(--brand))";

/** Sufixo ordinal em inglês (1st, 2nd, 3rd, 4th...). */
const enOrd = (n: number) => {
  const t = n % 100;
  return t >= 11 && t <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
};
const B = ({ children }: { children: ReactNode }) => <b className="text-fg">{children}</b>;

const M = msgs({
  semanais: { pt: "Recompensas semanais", en: "Weekly rewards", es: "Recompensas semanales" },
  mensalTop: { pt: "Top PVP mensal", en: "Monthly PvP top", es: "Top PvP mensual" },
  apurando: { pt: "apurando", en: "tallying", es: "contabilizando" },
  faltamT: { pt: "faltam {t}", en: "{t} left", es: "faltan {t}" },
  clockAria: { pt: "{nome}: {estado}. Abrir", en: "{nome}: {estado}. Open", es: "{nome}: {estado}. Abrir" },
  semanalZera: { pt: "Semanal zera em", en: "Weekly resets in", es: "Semanal se reinicia en" },
  mensalFecha: { pt: "Mensal fecha em", en: "Monthly closes in", es: "Mensual cierra en" },
  apurandoCap: { pt: "Apurando…", en: "Tallying…", es: "Contabilizando…" },
  verRecompensas: { pt: "ver recompensas", en: "view rewards", es: "ver recompensas" },
  verTop: { pt: "ver Top mensal", en: "view monthly top", es: "ver Top mensual" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  apurandoVirada: { pt: "Apurando a virada…", en: "Tallying the reset…", es: "Contabilizando el cierre…" },
  entregando: { pt: "Os prêmios da semana passada estão sendo entregues.", en: "Last week's prizes are being delivered.", es: "Los premios de la semana pasada se están entregando." },
  carregando: { pt: "Carregando…", en: "Loading…", es: "Cargando…" },
  faltamPos: {
    pt: (v: { n: number }) => `Faltam ${v.n} ${v.n === 1 ? "partida" : "partidas"} de posicionamento`,
    en: (v: { n: number }) => `${v.n} placement ${v.n === 1 ? "match" : "matches"} left`,
    es: (v: { n: number }) => `${v.n === 1 ? "Falta" : "Faltan"} ${v.n} ${v.n === 1 ? "partida" : "partidas"} de posicionamiento`,
  },
  termine: { pt: "Termine as {n} partidas para entrar na Tabela.", en: "Finish the {n} matches to enter the ranking.", es: "Termina las {n} partidas para entrar en la clasificación." },
  semPosicao: { pt: "Sem posição na Tabela", en: "No position in the ranking", es: "Sin posición en la clasificación" },
  faltamTop: { pt: "Faltam {n} PR para entrar no Top {top}.", en: "{n} PR to go to reach the Top {top}.", es: "Faltan {n} PR para entrar en el Top {top}." },
  foraTop: { pt: "Fora do Top {top}: leva os ovos da sua faixa.", en: "Outside the Top {top}: you get your tier's eggs.", es: "Fuera del Top {top}: recibes los huevos de tu liga." },
  levaOvos: { pt: "Você leva os ovos da sua faixa.", en: "You get your tier's eggs.", es: "Recibes los huevos de tu liga." },
  jogue: { pt: "Jogue partidas para subir de faixa e ganhar ovos.", en: "Play matches to climb tiers and earn eggs.", es: "Juega partidas para subir de liga y ganar huevos." },
  diamantes: { pt: "Diamantes", en: "Diamonds", es: "Diamantes" },
  seAcabasse: { pt: "Se a semana acabasse agora", en: "If the week ended now", es: "Si la semana terminara ahora" },
  fechaEm: { pt: "fecha em", en: "closes in", es: "cierra en" },
  pagas: {
    pt: "Pagas todo sábado, 23h59 (Brasília), pela posição final na Tabela e, do 101º para baixo, pelo tier.",
    en: "Paid every Saturday at 11:59 PM (Brasília time), by final ranking position and, from 101st down, by tier.",
    es: "Se pagan cada sábado a las 23:59 (hora de Brasilia), según la posición final en la clasificación y, del 101.º hacia abajo, según la liga.",
  },
  nenhumaConectada: { pt: "Nenhuma conta conectada.", en: "No accounts connected.", es: "Ninguna cuenta conectada." },
  comoVirada: { pt: "Como funciona a virada", en: "How the reset works", es: "Cómo funciona el cierre" },
  quando: {
    pt: <><B>Quando.</B> Todo sábado às 23h59 (horário de Brasília) a Tabela fecha e os prêmios saem pela posição final. A semana nova começa zerada.</>,
    en: <><B>When.</B> Every Saturday at 11:59 PM (Brasília time) the ranking closes and prizes go out by final position. The new week starts from zero.</>,
    es: <><B>Cuándo.</B> Cada sábado a las 23:59 (hora de Brasilia) la clasificación cierra y los premios salen según la posición final. La nueva semana empieza desde cero.</>,
  },
  quem: {
    pt: <><B>Quem recebe.</B> Do 1º ao 100º pela posição; do 101º para baixo, pelo tier. Só entra quem terminou o posicionamento e jogou nas últimas 24 horas: um dia sem jogar derruba Mestre, Grão-Mestre e Challenger para o Diamante antes da virada.</>,
    en: <><B>Who gets paid.</B> 1st to 100th by position; from 101st down, by tier. Only accounts that finished placement and played in the last 24 hours count: a day without playing drops Master, Grandmaster and Challenger to Diamond before the reset.</>,
    es: <><B>Quién recibe.</B> Del 1.º al 100.º según la posición; del 101.º hacia abajo, según la liga. Solo entra quien terminó el posicionamiento y jugó en las últimas 24 horas: un día sin jugar baja a Maestro, Gran Maestro y Challenger a Diamante antes del cierre.</>,
  },
  comoChega: {
    pt: <><B>Como chega.</B> Boosts e ovos entram sozinhos na conta, sem precisar estar online na virada. Os ovos chegam na mochila e chocam na Chocadeira.</>,
    en: <><B>How it arrives.</B> Boosts and eggs land in the account on their own, no need to be online at the reset. Eggs go to the backpack and hatch in the Incubator.</>,
    es: <><B>Cómo llega.</B> Los boosts y los huevos entran solos en la cuenta, sin necesidad de estar en línea en el cierre. Los huevos llegan a la mochila y eclosionan en la Incubadora.</>,
  },
  tabelaPremios: { pt: "Tabela de prêmios", en: "Prize table", es: "Tabla de premios" },
  tipoPremio: { pt: "Tipo de prêmio", en: "Prize type", es: "Tipo de premio" },
  porPosicao: { pt: "Por posição", en: "By position", es: "Por posición" },
  ovosFaixa: { pt: "Ovos por faixa", en: "Eggs by tier", es: "Huevos por liga" },
  top100Ovos: { pt: "Do 1º ao 100º, todos levam também 2× Mystery Egg P4.", en: "From 1st to 100th, everyone also gets 2× Mystery Egg P4.", es: "Del 1.º al 100.º, todos reciben también 2× Mystery Egg P4." },
  foraTop100: {
    pt: <>Fora do Top 100, cada faixa leva o pacote de <B>Mystery Eggs</B> do seu tier, na tabela final ou não.</>,
    en: <>Outside the Top 100, each tier gets its own <B>Mystery Eggs</B> bundle, whether in the final ranking or not.</>,
    es: <>Fuera del Top 100, cada liga recibe el paquete de <B>Mystery Eggs</B> de su nivel, esté o no en la clasificación final.</>,
  },
  semOvos: { pt: "sem ovos", en: "no eggs", es: "sin huevos" },
  falhaMensal: { pt: "Falha ao ler o Top mensal", en: "Failed to load the monthly top", es: "Error al leer el Top mensual" },
  gemasAlt: { pt: "gemas", en: "gems", es: "gemas" },
  bandUm: {
    pt: (v: { a: number }) => `${v.a}º`,
    en: (v: { a: number }) => `${v.a}${enOrd(v.a)}`,
    es: (v: { a: number }) => `${v.a}.º`,
  },
  bandDe: {
    pt: (v: { a: number; b: number; fa: string; fb: string }) => `${v.fa}º ao ${v.fb}º`,
    en: (v: { a: number; b: number; fa: string; fb: string }) => `${v.fa}${enOrd(v.a)} to ${v.fb}${enOrd(v.b)}`,
    es: (v: { a: number; b: number; fa: string; fb: string }) => `${v.fa}.º al ${v.fb}.º`,
  },
  comoFunciona: { pt: "Como funciona", en: "How it works", es: "Cómo funciona" },
  hPontos: {
    pt: <><B>Pontos.</B> Cada vitória no PVP ranqueado soma pontos no mês; a Tabela mensal ordena por eles.</>,
    en: <><B>Points.</B> Every ranked PvP win adds points for the month; the monthly ranking is sorted by them.</>,
    es: <><B>Puntos.</B> Cada victoria en PvP clasificatorio suma puntos en el mes; la clasificación mensual se ordena por ellos.</>,
  },
  hValidas: {
    pt: (v: { m: number; d: number }) => <><B>Partidas válidas.</B> São necessárias {v.m} partidas válidas no mês e uma conta com pelo menos {v.d} dias.</>,
    en: (v: { m: number; d: number }) => <><B>Valid matches.</B> You need {v.m} valid matches in the month and an account at least {v.d} days old.</>,
    es: (v: { m: number; d: number }) => <><B>Partidas válidas.</B> Se necesitan {v.m} partidas válidas en el mes y una cuenta con al menos {v.d} días.</>,
  },
  hPremio: {
    pt: (v: { p: string }) => <><B>Prêmio.</B> {v.p}% da arrecadação das comissões do Mercado em Gemas vira prêmio, dividido entre as 2.000 primeiras vagas.</>,
    en: (v: { p: string }) => <><B>Prize.</B> {v.p}% of the Market's Gem commission revenue becomes the prize, split among the first 2,000 spots.</>,
    es: (v: { p: string }) => <><B>Premio.</B> El {v.p}% de lo recaudado en comisiones del Mercado en Gemas se convierte en premio, dividido entre las primeras 2.000 plazas.</>,
  },
  hFechamento: {
    pt: <><B>Fechamento.</B> Dia 1º, 00h de Brasília; o resultado sai às 00h05 e as Gemas entram sozinhas.</>,
    en: <><B>Closing.</B> On the 1st, 12:00 AM Brasília time; results come out at 12:05 AM and the Gems arrive on their own.</>,
    es: <><B>Cierre.</B> El día 1, a las 00:00 de Brasilia; el resultado sale a las 00:05 y las Gemas entran solas.</>,
  },
  seArrecadasse: {
    pt: (v: { n: string; gem: ReactNode }) => <>Se o mês arrecadasse <b className="tnum text-fg">{v.n}</b> {v.gem}</>,
    en: (v: { n: string; gem: ReactNode }) => <>If the month collected <b className="tnum text-fg">{v.n}</b> {v.gem}</>,
    es: (v: { n: string; gem: ReactNode }) => <>Si el mes recaudara <b className="tnum text-fg">{v.n}</b> {v.gem}</>,
  },
  cada: { pt: "cada", en: "each", es: "cada uno" },
  tentar: { pt: "Tentar de novo", en: "Try again", es: "Intentar de nuevo" },
  carregandoMensal: { pt: "Carregando o Top mensal…", en: "Loading the monthly top…", es: "Cargando el Top mensual…" },
  arrecadacaoEm: { pt: "Arrecadação do Mercado em {mes}", en: "Market revenue in {mes}", es: "Recaudación del Mercado en {mes}" },
  gemas: { pt: "Gemas", en: "Gems", es: "Gemas" },
  comissao: { pt: "comissão de {n} vendas em Gemas no Mercado da Comunidade", en: "commission from {n} Gem sales on the Community Market", es: "comisión de {n} ventas en Gemas en el Mercado de la Comunidad" },
  viraPremio: { pt: "{p}% vira prêmio", en: "{p}% becomes the prize", es: "{p}% se convierte en premio" },
  fechaEmT: { pt: "Fecha em {t}", en: "Closes in {t}", es: "Cierra en {t}" },
  dia1: { pt: "dia 1º, 00h de Brasília; o resultado sai às 00h05", en: "on the 1st, 12:00 AM Brasília time; results come out at 12:05 AM", es: "día 1, 00:00 de Brasilia; el resultado sale a las 00:05" },
  premioFaixa: { pt: "Prêmio por faixa", en: "Prize by band", es: "Premio por franja" },
  daArrecadacao: { pt: "{p}% da arrecadação", en: "{p}% of revenue", es: "{p}% de la recaudación" },
  voceCada: { pt: "você · cada", en: "you · each", es: "tú · cada uno" },
  tabelaDe: { pt: "Tabela de {mes}", en: "{mes} ranking", es: "Clasificación de {mes}" },
  minhaPosicao: { pt: "Minha posição", en: "My position", es: "Mi posición" },
  topMensal: { pt: "Top mensal", en: "Monthly top", es: "Top mensual" },
  treinador: { pt: "Treinador", en: "Trainer", es: "Entrenador" },
  pontos: { pt: "Pontos", en: "Points", es: "Puntos" },
  vd: { pt: "V / D", en: "W / L", es: "V / D" },
  validas: { pt: "Válidas", en: "Valid", es: "Válidas" },
  premio: { pt: "Prêmio", en: "Prize", es: "Premio" },
  voce: { pt: "você", en: "you", es: "tú" },
  ninguemMes: { pt: "Ainda não há ninguém na Tabela deste mês.", en: "No one is in this month's ranking yet.", es: "Aún no hay nadie en la clasificación de este mes." },
  paginas: { pt: "Páginas da tabela", en: "Ranking pages", es: "Páginas de la clasificación" },
  pagAnterior: { pt: "Página anterior", en: "Previous page", es: "Página anterior" },
  pagina: { pt: "Página {a} de {b}", en: "Page {a} of {b}", es: "Página {a} de {b}" },
  proxPagina: { pt: "Próxima página", en: "Next page", es: "Página siguiente" },
  noPremio: { pt: "Você está no prêmio: {n} Gemas se o mês fechasse agora.", en: "You're in the prize: {n} Gems if the month closed now.", es: "Estás en el premio: {n} Gemas si el mes cerrara ahora." },
  mesmaEquipe: { pt: "Contas da mesma equipe do jogo não concorrem ao prêmio.", en: "Accounts on the same in-game team don't compete for the prize.", es: "Las cuentas del mismo equipo del juego no compiten por el premio." },
  contaDias: { pt: "A conta precisa ter pelo menos {d} dias para concorrer.", en: "The account must be at least {d} days old to compete.", es: "La cuenta debe tener al menos {d} días para competir." },
  faltamValidas: {
    pt: (v: { n: number }) => `Faltam ${v.n} ${v.n === 1 ? "partida válida" : "partidas válidas"} para entrar na disputa.`,
    en: (v: { n: number }) => `${v.n} more valid ${v.n === 1 ? "match" : "matches"} to enter the race.`,
    es: (v: { n: number }) => `${v.n === 1 ? "Falta" : "Faltan"} ${v.n} ${v.n === 1 ? "partida válida" : "partidas válidas"} para entrar en la competencia.`,
  },
  ganhe: { pt: "Ganhe partidas ranqueadas para somar pontos no mês.", en: "Win ranked matches to earn points this month.", es: "Gana partidas clasificatorias para sumar puntos en el mes." },
  fora2000: { pt: "Fora das 2.000 vagas por enquanto: cada vitória conta.", en: "Outside the 2,000 spots for now: every win counts.", es: "Fuera de las 2.000 plazas por ahora: cada victoria cuenta." },
  suaPosMes: { pt: "Sua posição no mês", en: "Your position this month", es: "Tu posición en el mes" },
  suaPos: { pt: "Sua posição", en: "Your position", es: "Tu posición" },
  seusPontos: { pt: "Seus pontos", en: "Your points", es: "Tus puntos" },
  validasMin: { pt: "Válidas (mín. {n})", en: "Valid (min. {n})", es: "Válidas (mín. {n})" },
  mesAnterior: { pt: "Mês anterior · {mes}", en: "Previous month · {mes}", es: "Mes anterior · {mes}" },
  primeiro: {
    pt: "O primeiro resultado aparece aqui depois do fechamento do mês (dia 1º, às 00h05 de Brasília).",
    en: "The first result shows up here after the month closes (on the 1st, at 12:05 AM Brasília time).",
    es: "El primer resultado aparece aquí después del cierre del mes (día 1, a las 00:05 de Brasilia).",
  },
  pago: { pt: "Pago", en: "Paid", es: "Pagado" },
  conferencia: { pt: "Em conferência", en: "Under review", es: "En revisión" },
  arrecadou: { pt: "Arrecadou", en: "Collected", es: "Recaudó" },
  premioTotal: { pt: "Prêmio total", en: "Total prize", es: "Premio total" },
  premiados: { pt: "Premiados", en: "Winners", es: "Premiados" },
  meuPremio: {
    pt: (v: { pos: string; n: string; st: "ok" | "pago" | "conf" }) => `${v.pos}: ${v.n} Gemas ${v.st === "ok" ? "já entraram na conta." : v.st === "pago" ? "estão entrando." : "serão pagas depois da conferência."}`,
    en: (v: { pos: string; n: string; st: "ok" | "pago" | "conf" }) => `${v.pos}: ${v.n} Gems ${v.st === "ok" ? "are already in the account." : v.st === "pago" ? "are coming in." : "will be paid after review."}`,
    es: (v: { pos: string; n: string; st: "ok" | "pago" | "conf" }) => `${v.pos}: ${v.n} Gemas ${v.st === "ok" ? "ya entraron en la cuenta." : v.st === "pago" ? "están entrando." : "se pagarán después de la revisión."}`,
  },
  naoPremiado: { pt: "Você não ficou entre os premiados.", en: "You weren't among the winners.", es: "No quedaste entre los premiados." },
});

/** Relógio de 1 s só enquanto alguém precisa dele. */
function useClock(kind: ClockKind): Clock {
  const [c, set] = useState(() => clockOf(kind));
  useEffect(() => {
    set(clockOf(kind));
    const i = setInterval(() => set(clockOf(kind)), 1000);
    return () => clearInterval(i);
  }, [kind]);
  return c;
}

// ------------------------------------------------------------------ contador do resumo
/** Bloco do resumo com a contagem até a virada (semanal ou mensal); abre a aba correspondente. */
export function RewardClock({ kind, onOpen }: { kind: ClockKind; onOpen: () => void }) {
  const t = useT();
  const c = useClock(kind);
  const week = kind === "week";
  const accent = week ? GOLD : VIOLET;
  const hot = c.mood === "brasa" || c.mood === "apurando";
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t(M.clockAria, { nome: t(week ? M.semanais : M.mensalTop), estado: c.counting ? t(M.apurando) : t(M.faltamT, { t: countdown(c.left) }) })}
      className="tile group relative flex min-w-0 items-center gap-2.5 overflow-hidden px-3 py-2.5 text-left transition-colors hover:bg-raised"
    >
      <span className="hidden size-9 shrink-0 items-center justify-center rounded-full sm:flex" style={{ background: `color-mix(in srgb, ${accent} 14%, transparent)`, color: accent }}>
        {week ? <Trophy className="size-4" aria-hidden /> : <Gem className="size-4" aria-hidden />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-medium text-mute">{week ? t(M.semanalZera) : t(M.mensalFecha)}</span>
        <span className={`tnum block whitespace-nowrap font-display text-base font-bold leading-tight sm:text-lg ${hot ? "text-danger" : "text-fg"}`}>
          {c.counting ? t(M.apurandoCap) : countdown(c.left)}
        </span>
        <span className="flex items-center gap-0.5 truncate text-[11px] text-mute group-hover:text-fg">{week ? t(M.verRecompensas) : t(M.verTop)}<ChevronRight className="size-3 shrink-0" aria-hidden /></span>
      </span>
      <span className="absolute inset-x-0 bottom-0 h-0.5 bg-raised" aria-hidden>
        <i className="block h-full origin-left" style={{ background: accent, transform: `scaleX(${c.progress.toFixed(4)})` }} />
      </span>
    </button>
  );
}

/** Troca a conta cujos dados aparecem (a posição é de cada conta). */
function AccountPick({ accounts, value, onChange }: { accounts: PvpAccount[]; value: number; onChange: (id: number) => void }) {
  const t = useT();
  if (accounts.length < 2) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-1.5" role="group" aria-label={t(M.conta)}>
      {accounts.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={a.id === value}
          onClick={() => onChange(a.id)}
          data-active={a.id === value}
          className="btn shrink-0"
        >
          {a.nick}
        </button>
      ))}
    </div>
  );
}

const Chip = ({ icon, name, value }: { icon: string; name: string; value: string }) => (
  <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-lg bg-raised py-1 pl-1.5 pr-2.5" title={`${name} ${value}`}>
    <img src={icon} alt="" width={24} height={24} loading="lazy" className={`size-6 shrink-0 object-contain [image-rendering:pixelated]`} />
    <span className="min-w-0 text-xs leading-tight">
      <span className="block truncate text-fg">{name}</span>
      <b className="tnum font-semibold text-fg">{value}</b>
    </span>
  </span>
);

const EggChips = ({ eggs }: { eggs: Eggs | null }) => (
  <>
    {(["p2", "p3", "p4"] as const).filter((k) => (eggs?.[k] ?? 0) > 0).map((k) => (
      <Chip key={k} icon={EGGS[k].icon} name={EGGS[k].name} value={`×${eggs?.[k]}`} />
    ))}
  </>
);

/** Nicks das contas que caem numa faixa da tabela de prêmios. */
const Mine = ({ nicks }: { nicks: string[] }) =>
  nicks.length ? (
    <span className="flex flex-wrap gap-1">
      {nicks.map((n) => (
        <span key={n} className="max-w-[9rem] truncate rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-semibold text-brand">{n}</span>
      ))}
    </span>
  ) : null;

// ------------------------------------------------------------------ recompensas semanais
function weekPreview(a: PvpAccount | undefined, clock: Clock) {
  if (clock.counting) return { title: tr(M.apurandoVirada), sub: tr(M.entregando), prize: null, eggs: null as Eggs | null, pos: 0 };
  const rank = a?.rank;
  if (!a || !rank) return { title: tr(M.carregando), sub: "", prize: null, eggs: null, pos: 0 };
  if ((rank.partidas ?? 0) < PLACEMENT_MATCHES) {
    const left = PLACEMENT_MATCHES - (rank.partidas ?? 0);
    return { title: tr(M.faltamPos, { n: left }), sub: tr(M.termine, { n: PLACEMENT_MATCHES }), prize: null, eggs: null, pos: 0 };
  }
  const pos = Number(a.finalPosition ?? a.position) || 0;
  const prize = prizeAt(pos);
  const eggs = eggsOf(pos, rank.tierId);
  if (prize) return { title: rankLine(pos), sub: tr(prize.sub), prize, eggs, pos };
  const cut = a.finalCut != null ? Number(a.finalCut) : NaN;
  const missing = Number.isFinite(cut) ? Math.max(1, cut - (rank.pontos || 0) + 1) : 0;
  return {
    title: pos < 1 ? tr(M.semPosicao) : rankLine(pos),
    sub: pos >= 1 && missing > 0 ? tr(M.faltamTop, { n: nf.format(missing), top: TOP_AWARDED }) : pos >= 1 ? tr(M.foraTop, { top: TOP_AWARDED }) : eggs ? tr(M.levaOvos) : tr(M.jogue),
    prize: null,
    eggs,
    pos,
  };
}

function PrizeChips({ prize, eggs }: { prize: WeeklyPrize | null; eggs: Eggs | null }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {prize && (Object.entries(prize.hours) as [BoostKey, number][]).map(([k, h]) => <Chip key={k} icon={BOOSTS[k].icon} name={BOOSTS[k].name} value={boostTime(h)} />)}
      <EggChips eggs={eggs} />
      {prize && prize.diamonds > 0 && <Chip icon={DIAMOND_ICON} name={t(M.diamantes)} value={nf.format(prize.diamonds)} />}
    </div>
  );
}

/** Aba Recompensas: o que cada conta leva se a semana fechasse agora, ao lado da tabela de prêmios do jogo. */
export function WeeklyPanel({ accounts }: { accounts: PvpAccount[] }) {
  const t = useT();
  const clock = useClock("week");
  const [view, setView] = useState<"pos" | "eggs">("pos");
  const rows = accounts.map((a) => ({ a, pre: weekPreview(a, clock) }));
  const tierOf = (a: PvpAccount) => {
    const ti = a.rank && a.rank.partidas >= PLACEMENT_MATCHES ? a.rank.tierId : "";
    return ti === "challenger" ? "graomestre" : ti;
  };
  return (
    <div className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="card min-w-0 p-3 sm:p-4" aria-label={t(M.seAcabasse)}>
        <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h3 className="section-title">{t(M.seAcabasse)}</h3>
          <span className="text-sm text-mute">
            {t(M.fechaEm)} <b className={`tnum ${clock.mood === "brasa" ? "text-danger" : "text-fg"}`}>{clock.counting ? "…" : countdown(clock.left)}</b>
          </span>
        </header>
        <p className="mt-0.5 text-xs text-mute">{t(M.pagas)}</p>

        <ul className="mt-3 space-y-2" aria-live="polite">
          {rows.map(({ a, pre }) => {
            const placing = (a.rank?.partidas ?? 0) < PLACEMENT_MATCHES;
            return (
              <li key={a.id} className={`rounded-lg border p-2.5 ${pre.prize ? "border-brand/40 bg-brand/[0.06]" : "border-transparent bg-tile"}`}>
                <div className="flex items-center gap-2.5">
                  {a.rank ? (
                    <img src={rankIcon(placing ? "bronze" : a.rank.tierId)} alt={TIER_NAME[a.rank.tierId] ? t(TIER_NAME[a.rank.tierId]) : ""} width={40} height={40} className={`size-10 shrink-0 object-contain ${placing ? "opacity-50 grayscale" : ""}`} />
                  ) : (
                    <span className="size-10 shrink-0 rounded-full bg-raised" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="flex min-w-0 items-baseline gap-2">
                      <b className="truncate text-sm">{a.nick}</b>
                      {a.rank && !placing && <span className="shrink-0 text-xs" style={{ color: TIER_COLOR[a.rank.tierId] }}>{rankLabel(a.rank)}</span>}
                    </p>
                    <p className="truncate font-display text-sm font-bold">{pre.title}</p>
                    {pre.sub && <p className="text-xs text-mute">{pre.sub}</p>}
                  </div>
                </div>
                {(pre.prize || pre.eggs) && (
                  <div className="mt-2">
                    <PrizeChips prize={pre.prize} eggs={pre.eggs} />
                  </div>
                )}
              </li>
            );
          })}
          {!rows.length && <li className="rounded-lg bg-tile p-4 text-center text-sm text-mute">{t(M.nenhumaConectada)}</li>}
        </ul>

        <details className="group mt-3 rounded-lg bg-tile">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <CircleHelp className="size-4 text-mute" aria-hidden /> {t(M.comoVirada)}
            <ChevronDown className="ml-auto size-4 text-mute transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <ul className="space-y-2 px-3 pb-3 text-sm text-mute">
            <li>{t(M.quando)}</li>
            <li>{t(M.quem)}</li>
            <li>{t(M.comoChega)}</li>
          </ul>
        </details>
      </section>

      <section className="card min-w-0 p-3 sm:p-4" aria-label={t(M.tabelaPremios)}>
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-title">{t(M.tabelaPremios)}</h3>
          <Seg
            label={t(M.tipoPremio)}
            value={view}
            onChange={setView}
            options={[
              { id: "pos", label: t(M.porPosicao) },
              { id: "eggs", label: t(M.ovosFaixa) },
            ]}
          />
        </header>
        {view === "pos" ? (
          <>
            <p className="mt-1 text-xs text-mute">{t(M.top100Ovos)}</p>
            <ul className="mt-2 space-y-2">
              {WEEKLY_PRIZES.map((p) => {
                const here = rows.filter(({ pre }) => pre.pos >= p.from && pre.pos <= p.to).map(({ a }) => a.nick);
                return (
                  <li key={p.key} className={`rounded-lg border p-2.5 ${here.length ? "border-brand/50 bg-brand/[0.07]" : "border-transparent bg-tile"}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <div className="flex w-32 shrink-0 items-center gap-2">
                        <img src={p.art.medal ? MEDAL_ICON[p.art.medal] : rankIcon(p.art.tier ?? "challenger")} alt="" width={36} height={36} className="size-9 object-contain [image-rendering:pixelated]" />
                        <div className="leading-tight">
                          <b className="block text-sm">{t(p.label)}</b>
                          <span className="text-xs text-mute">{t(p.sub)}</span>
                        </div>
                      </div>
                      <PrizeChips prize={p} eggs={{ p4: 2 }} />
                    </div>
                    {here.length > 0 && <div className="mt-2"><Mine nicks={here} /></div>}
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <>
            <p className="mt-1 text-xs text-mute">
              {t(M.foraTop100)}
            </p>
            <ul className="mt-2 space-y-2">
              {EGG_TIER_ORDER.map((ti) => {
                const eggs = TIER_EGGS[ti] ?? null;
                const here = accounts.filter((a) => tierOf(a) === ti).map((a) => a.nick);
                return (
                  <li key={ti} className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border p-2.5 ${here.length ? "border-brand/50 bg-brand/[0.07]" : "border-transparent bg-tile"}`}>
                    <div className="flex w-32 shrink-0 items-center gap-2">
                      <img src={rankIcon(ti)} alt="" width={36} height={36} loading="lazy" className="size-9 object-contain" />
                      <b className="block text-sm" style={{ color: TIER_COLOR[ti] }}>{tierName(ti)}</b>
                    </div>
                    {eggs ? <EggChips eggs={eggs} /> : <span className="text-sm text-mute">{t(M.semOvos)}</span>}
                    {here.length > 0 && <div className="basis-full"><Mine nicks={here} /></div>}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Top mensal
function useMonthly(account: number, page: number) {
  const [data, setData] = useState<MonthlyTop | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);

  const load = useCallback(async (silent = false) => {
    const mine = ++seq.current;
    if (!silent) setLoading(true);
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const d = await monthlyApi.get(account, page);
        if (mine !== seq.current) return;
        setData(d);
        setErr("");
        setLoading(false);
        return;
      } catch (e) {
        if (mine !== seq.current) return;
        if (attempt === 2) {
          setErr(e instanceof Error ? e.message : tr(M.falhaMensal));
          setLoading(false);
          return;
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
    }
  }, [account, page]);

  useEffect(() => {
    void load();
    const i = setInterval(() => !document.hidden && void load(true), 60_000);
    return () => {
      seq.current++;
      clearInterval(i);
    };
  }, [load]);
  return { data, err, loading, retry: () => void load() };
}

const simValue = (step: number) => {
  const v = 10 ** (4 + (Math.max(0, Math.min(100, step)) / 100) * 4);
  const order = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / order) * order;
};
const simStep = (v: number) => Math.round(((Math.log10(Math.max(1e4, Math.min(1e8, v))) - 4) / 4) * 100);

function Gem14({ n = 14 }: { n?: number }) {
  const t = useT();
  return <img src={GEM_ICON} alt={t(M.gemasAlt)} width={n} height={n} className="inline-block align-[-2px] [image-rendering:pixelated]" style={{ width: n, height: n }} />;
}
const bandLabel = (f: Pick<MonthlyBand, "de" | "ate">) => (f.de === f.ate ? tr(M.bandUm, { a: f.de }) : tr(M.bandDe, { a: f.de, b: f.ate, fa: nf.format(f.de), fb: nf.format(f.ate) }));
const pct = (bp: number) => (bp / 100).toLocaleString(locale());

/** Aba Top mensal: arrecadação, prêmio por faixa, a linha da conta escolhida e a tabela do mês. */
export function MonthlyPanel({ accounts }: { accounts: PvpAccount[] }) {
  const t = useT();
  const clock = useClock("month");
  const [accId, setAccId] = useState(() => (accounts.find((a) => a.online) ?? accounts[0])?.id ?? 1);
  const [page, setPage] = useState(0);
  const [help, setHelp] = useState(false);
  const [sim, setSim] = useState<number | null>(null);
  const { data, err, loading, retry } = useMonthly(accId, page);
  const tableRef = useRef<HTMLElement>(null);
  const myPage = data?.eu?.pos ? Math.floor((data.eu.pos - 1) / (data.tabela?.porPagina || 100)) : null;

  const total = data?.tabela?.total ?? 0;
  const per = data?.tabela?.porPagina || 100;
  const pages = Math.max(1, Math.ceil(total / per));
  const goto = (p: number) => {
    setPage(Math.max(0, Math.min(pages - 1, p)));
    requestAnimationFrame(() => tableRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const minMatches = data?.partidasMin ?? MONTHLY_MIN_MATCHES;
  const minDays = data?.contaDiasMin ?? MONTHLY_MIN_DAYS;
  const prizeOf = (vaga: number) => data?.faixas.find((f) => vaga >= f.de && vaga <= f.ate)?.porPosicao ?? 0;

  const base = sim ?? (data && data.arrecadado > 1e4 ? simValue(simStep(data.arrecadado)) : 1_000_000);
  const bands = useMemo(() => simulateBands(base), [base]);

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <AccountPick accounts={accounts} value={accId} onChange={(id) => { setAccId(id); setPage(0); }} />
        </div>
        <button type="button" className="btn shrink-0" aria-expanded={help} aria-controls="pvpm-help" onClick={() => setHelp((h) => !h)}>
          <CircleHelp className="size-4" aria-hidden /> <span className="hidden sm:inline">{t(M.comoFunciona)}</span>
        </button>
      </div>

      {help && (
        <section id="pvpm-help" className="card p-3 text-sm text-mute sm:p-4">
          <ul className="space-y-2">
            <li>{t(M.hPontos)}</li>
            <li>{t(M.hValidas, { m: minMatches, d: minDays })}</li>
            <li>{t(M.hPremio, { p: pct(data?.pctBp ?? 5000) })}</li>
            <li>{t(M.hFechamento)}</li>
          </ul>
          <div className="mt-3 rounded-lg bg-tile p-2.5">
            <label htmlFor="pvpm-sim" className="block text-xs">{t(M.seArrecadasse, { n: nf.format(base), gem: <Gem14 /> })}</label>
            <input id="pvpm-sim" type="range" min={0} max={100} step={1} value={simStep(base)} onChange={(e) => setSim(simValue(Number(e.target.value)))} className="mt-2 w-full accent-[#b66bff]" />
            <ul className="mt-1.5 space-y-0.5 text-xs">
              {bands.map((f) => (
                <li key={f.de} className="flex justify-between gap-2"><b className="text-fg">{bandLabel(f)}</b><span className="tnum">{nf.format(f.porPosicao)} <Gem14 n={12} /> {t(M.cada)}</span></li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {err && !data && (
        <div className="rounded-xl bg-danger/10 p-3 text-sm text-danger" role="alert">
          {err} <button type="button" className="btn ml-2" onClick={retry}>{t(M.tentar)}</button>
        </div>
      )}
      {!data && !err && <p className="card flex items-center justify-center gap-2 py-12 text-mute"><Loader2 className="size-4 animate-spin" aria-hidden /> {t(M.carregandoMensal)}</p>}

      {data && (
        <div className="grid gap-3 sm:gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
          <div className="min-w-0 space-y-3 sm:space-y-4">
            <section className="card flex flex-col gap-3 p-3 sm:p-4">
              <div className="flex items-center gap-3">
                <img src={GEM_ICON} alt="" width={48} height={48} className="size-12 shrink-0 object-contain [image-rendering:pixelated]" />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-mute">{t(M.arrecadacaoEm, { mes: monthName(data.mes) })}</p>
                  <p className="tnum font-display text-2xl font-bold leading-tight text-fg sm:text-3xl">{nf.format(data.arrecadado)} <span className="text-base font-semibold text-mute">{t(M.gemas)}</span></p>
                  <p className="text-xs text-mute">{t(M.comissao, { n: nf.format(data.vendas ?? 0) })}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-tile p-2.5">
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#c89bff]">
                  {t(M.viraPremio, { p: pct(data.pctBp ?? 5000) })} <b className="tnum font-semibold text-fg">{nf.format(data.pool ?? 0)}</b> <Gem14 n={16} />
                </span>
                <span className={`tnum text-sm font-semibold ${clock.mood === "brasa" ? "text-danger" : "text-fg"}`}>{clock.counting ? t(M.apurandoCap) : t(M.fechaEmT, { t: countdown(clock.left) })}</span>
                <span className="block h-1.5 w-full overflow-hidden rounded-full bg-raised" aria-hidden>
                  <i className="block h-full origin-left rounded-full" style={{ background: GOLD, transform: `scaleX(${clock.progress.toFixed(4)})` }} />
                </span>
                <span className="text-[11px] leading-snug text-mute">{t(M.dia1)}</span>
              </div>
            </section>

            <section className="grid gap-2 sm:grid-cols-3 xl:grid-cols-1" aria-label={t(M.premioFaixa)}>
              {data.faixas.map((f, i) => {
                const mine = (data.eu?.vaga ?? 0) >= f.de && (data.eu?.vaga ?? 0) <= f.ate;
                return (
                  <article key={f.de} className={`flex items-center gap-3 rounded-lg border p-3 ${mine ? "border-brand/50 bg-brand/[0.07]" : "border-line bg-surface"}`}>
                    <img src={MEDAL_ICON[i + 1] ?? MEDAL_ICON[3]} alt="" width={36} height={36} className="size-9 shrink-0 object-contain [image-rendering:pixelated]" />
                    <div className="min-w-0 flex-1 leading-tight">
                      <b className="block text-sm">{bandLabel(f)}</b>
                      <span className="text-xs text-mute">{t(M.daArrecadacao, { p: pct(f.bp) })}</span>
                    </div>
                    <div className="shrink-0 text-right leading-tight">
                      <b className="tnum block font-display text-base font-bold text-fg">{nf.format(f.porPosicao)} <Gem14 n={14} /></b>
                      <span className="text-xs text-mute">{mine ? <span className="font-medium text-brand">{t(M.voceCada)}</span> : t(M.cada)}</span>
                    </div>
                  </article>
                );
              })}
            </section>

            <MyLine d={data} minMatches={minMatches} minDays={minDays} prizeOf={prizeOf} />
            <Previous d={data} />
          </div>

          <section ref={tableRef} className="card min-w-0 scroll-mt-2 p-3 sm:p-4" aria-label={t(M.tabelaDe, { mes: monthName(data.mes) })}>
            <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="section-title">{t(M.tabelaDe, { mes: monthName(data.mes) })}</h3>
              {myPage != null && myPage !== page && <button type="button" className="btn text-xs" onClick={() => goto(myPage)}>{t(M.minhaPosicao)}</button>}
            </header>
            {total ? (
              <div className={`overflow-hidden rounded-lg border border-line transition-opacity ${loading ? "opacity-60" : ""}`} role="table" aria-label={t(M.topMensal)} aria-busy={loading}>
                <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_4.25rem_5.25rem] bg-tile px-2 py-1.5 text-xs font-semibold text-mute sm:grid-cols-[3rem_minmax(0,1fr)_5rem_7.5rem_4.5rem_7rem]" role="row">
                  <span role="columnheader">#</span><span role="columnheader">{t(M.treinador)}</span><span className="text-right" role="columnheader">{t(M.pontos)}</span>
                  <span className="hidden text-right sm:block" role="columnheader">{t(M.vd)}</span><span className="hidden text-right sm:block" role="columnheader">{t(M.validas)}</span>
                  <span className="text-right" role="columnheader">{t(M.premio)}</span>
                </div>
                <div className="lg:max-h-[36rem] lg:overflow-y-auto">
                  {(data.tabela?.linhas ?? []).map((r) => {
                    const [pos, vaga, nick, pontos, v, d, validas, motivo] = r;
                    const mine = pos === data.eu?.pos;
                    const why = !vaga ? (MONTHLY_REASON[motivo] ?? MONTHLY_REASON[""]) : null;
                    const prize = vaga ? prizeOf(vaga) : 0;
                    return (
                      <div key={pos} role="row" className={`grid grid-cols-[2.25rem_minmax(0,1fr)_4.25rem_5.25rem] items-center border-t border-line px-2 py-1.5 text-sm sm:grid-cols-[3rem_minmax(0,1fr)_5rem_7.5rem_4.5rem_7rem] ${mine ? "bg-[#b66bff]/10" : ""} ${!vaga ? "opacity-70" : ""}`}>
                        <span role="cell" className="tnum">{vaga && vaga <= 3 ? <img src={MEDAL_ICON[vaga]} alt={tr(M.bandUm, { a: vaga })} width={22} height={22} className="size-5 object-contain [image-rendering:pixelated]" /> : <span className="text-mute">{vaga ? nf.format(vaga) : "—"}</span>}</span>
                        <span role="cell" className="flex min-w-0 items-center gap-1.5 font-semibold" style={mine ? { color: VIOLET } : undefined}>
                          <span className="truncate">{nick}</span>
                          {mine && <span className="shrink-0 rounded-full bg-[#b66bff]/15 px-1.5 py-0.5 text-[10px] font-medium">{t(M.voce)}</span>}
                        </span>
                        <span role="cell" className="tnum text-right font-semibold text-fg">{nf.format(pontos)}</span>
                        <span role="cell" className="tnum hidden whitespace-nowrap text-right text-mute sm:block">{nf.format(v)} / {nf.format(d)}</span>
                        <span role="cell" className={`tnum hidden text-right sm:block ${validas < minMatches ? "text-danger" : "text-mute"}`}>{nf.format(validas)}</span>
                        <span role="cell" className="tnum text-right">
                          {prize > 0 ? <>{nf.format(prize)} <Gem14 /></> : why ? <AbbrTip label={t(why.label)} text={t(why.hint)} className="text-xs text-mute" /> : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-lg bg-tile p-4 text-center text-sm text-mute">{t(M.ninguemMes)}</p>
            )}
            {total > 0 && (
              <nav className="mt-2 flex items-center justify-center gap-2" aria-label={t(M.paginas)}>
                <button type="button" className="btn" disabled={page <= 0 || loading} onClick={() => goto(page - 1)} aria-label={t(M.pagAnterior)}><ChevronLeft className="size-4" aria-hidden /></button>
                <span className="tnum min-w-28 text-center text-sm text-mute">{t(M.pagina, { a: nf.format(page + 1), b: nf.format(pages) })}</span>
                <button type="button" className="btn" disabled={page >= pages - 1 || loading} onClick={() => goto(page + 1)} aria-label={t(M.proxPagina)}><ChevronRight className="size-4" aria-hidden /></button>
              </nav>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function MyLine({ d, minMatches, minDays, prizeOf }: { d: MonthlyTop; minMatches: number; minDays: number; prizeOf: (v: number) => number }) {
  const t = useT();
  const eu = d.eu ?? {};
  const valid = Number(eu.validas) || 0;
  const missing = Math.max(0, minMatches - valid);
  let text: string;
  let tone: "ok" | "wait" | "out";
  if (eu.vaga) [text, tone] = [t(M.noPremio, { n: nf.format(prizeOf(eu.vaga)) }), "ok"];
  else if (eu.motivo === "equipe") [text, tone] = [t(M.mesmaEquipe), "out"];
  else if (eu.motivo === "conta") [text, tone] = [t(M.contaDias, { d: minDays }), "out"];
  else if (missing > 0 && (eu.motivo === "partidas" || valid > 0)) [text, tone] = [t(M.faltamValidas, { n: missing }), "wait"];
  else if (!(Number(eu.pontos) > 0)) [text, tone] = [t(M.ganhe), "out"];
  else [text, tone] = [t(M.fora2000), "wait"];
  const color = tone === "ok" ? "#5fd6a4" : tone === "wait" ? GOLD : "rgb(var(--mute))";
  return (
    <section className="card p-3 sm:p-4" aria-label={t(M.suaPosMes)}>
      <div className="grid grid-cols-3 gap-2 text-center sm:text-left">
        <div className="min-w-0"><small className="block text-xs text-mute">{t(M.suaPos)}</small><b className="tnum text-lg">{eu.vaga ? rankLine(eu.vaga) : "—"}</b></div>
        <div className="min-w-0"><small className="block text-xs text-mute">{t(M.seusPontos)}</small><b className="tnum text-lg">{nf.format(eu.pontos ?? 0)}</b></div>
        <div className="min-w-0">
          <small className="block text-xs text-mute">{t(M.validasMin, { n: minMatches })}</small>
          <b className="tnum text-lg">{nf.format(valid)}{missing > 0 ? <span className="text-sm text-mute">/{minMatches}</span> : <span style={{ color: "#5fd6a4" }}> ✓</span>}</b>
        </div>
      </div>
      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
        <i className="block h-full origin-left rounded-full" style={{ background: color, transform: `scaleX(${Math.min(1, valid / Math.max(1, minMatches)).toFixed(3)})` }} />
      </span>
      <p className="mt-2 text-sm" style={{ color }}>{text}</p>
    </section>
  );
}

function Previous({ d }: { d: MonthlyTop }) {
  const t = useT();
  const a = d.anterior;
  const [y, m] = d.mes.split("-").map(Number);
  const prev = monthName(new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7));
  if (!a) {
    return (
      <section className="card p-3 sm:p-4">
        <h3 className="text-sm font-semibold">{t(M.mesAnterior, { mes: prev })}</h3>
        <p className="mt-1 text-sm text-mute">{t(M.primeiro)}</p>
      </section>
    );
  }
  const paid = a.status === "pago";
  const mp = a.meuPremio;
  return (
    <section className="card p-3 sm:p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{t(M.mesAnterior, { mes: prev })}</h3>
        {a.premiados > 0 && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${paid ? "bg-success/15 text-success" : "bg-brand/15 text-brand"}`}>{paid ? t(M.pago) : t(M.conferencia)}</span>}
      </header>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <div className="min-w-0"><dt className="text-[11px] text-mute">{t(M.arrecadou)}</dt><dd className="tnum font-bold">{nf.format(a.arrecadado)} <Gem14 /></dd></div>
        <div className="min-w-0"><dt className="text-[11px] text-mute">{t(M.premioTotal)}</dt><dd className="tnum font-bold">{nf.format(a.gemas)} <Gem14 /></dd></div>
        <div className="min-w-0"><dt className="text-[11px] text-mute">{t(M.premiados)}</dt><dd className="tnum font-bold">{nf.format(a.premiados)}</dd></div>
      </dl>
      {a.top && a.top.length > 0 && (
        <ol className="mt-2 space-y-1 text-sm">
          {a.top.slice(0, 3).map((x, i) => (
            <li key={x.nick} className="flex items-center gap-2"><img src={MEDAL_ICON[i + 1]} alt={tr(M.bandUm, { a: i + 1 })} width={20} height={20} className="size-5 object-contain" /><b className="min-w-0 flex-1 truncate">{x.nick}</b><span className="tnum">{nf.format(x.gemas)} <Gem14 /></span></li>
          ))}
        </ol>
      )}
      <p className="mt-2 text-sm text-mute">
        {mp ? t(M.meuPremio, { pos: rankLine(mp.posicao), n: nf.format(mp.gemas), st: mp.creditado ? "ok" : paid ? "pago" : "conf" }) : t(M.naoPremiado)}
      </p>
    </section>
  );
}

