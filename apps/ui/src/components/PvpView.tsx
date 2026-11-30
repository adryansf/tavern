import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Loader2, Pencil, Play, Shield, Square, Swords, Trophy, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AbbrTip, Seg, Tabs } from "@/components/market/shared";
import { PokemonSheet } from "@/components/PokemonSheet";
import { MonthlyPanel, RewardClock, WeeklyPanel } from "@/components/PvpRewards";
import { PvpTeamEditor } from "@/components/PvpTeamEditor";
import { PokemonSprite } from "@/components/Sprites";
import { Reveal } from "@/components/ui";
import { usePref } from "@/lib/prefs";
import {
  clockMs,
  PLACEMENT_MATCHES,
  pvpApi,
  rankIcon,
  rankLabel,
  TIER_COLOR,
  tierName,
  usePvp,
  type LadderPage,
  type PvpAccount,
  type PvpMatch,
} from "@/lib/pvp";
import { TEAM_MAX } from "@/lib/pvpTeam";
import { serverNow } from "@/lib/telemetry";
import { fmtPct } from "@/lib/utils";
import { locale, msgs, tr, useT, type StrMsg } from "@/lib/i18n";

const EASE = [0.22, 1, 0.36, 1] as const;
const nfs: Record<string, Intl.NumberFormat> = {};
/** Números no idioma atual (quem desenha já re-renderiza ao trocar o idioma, via useT). */
const pt = { format: (n: number) => (nfs[locale()] ??= new Intl.NumberFormat(locale())).format(n) };
const VIOLET = "#b66bff";
const signed = (n: number) => `${n >= 0 ? "+" : ""}${pt.format(n)}`;
const errText = (e: unknown) => (e instanceof Error ? e.message : tr(M.falhou));

const M = msgs({
  falhou: { pt: "Falhou", en: "Failed", es: "Falló" },
  vitoria: { pt: "Vitória", en: "Win", es: "Victoria" },
  derrota: { pt: "Derrota", en: "Loss", es: "Derrota" },
  contra: { pt: "{res} contra {nick}", en: "{res} against {nick}", es: "{res} contra {nick}" },
  contraPr: { pt: "{res} contra {nick} ({d} PR)", en: "{res} against {nick} ({d} PR)", es: "{res} contra {nick} ({d} PR)" },
  v: { pt: "V", en: "W", es: "V" },
  d: { pt: "D", en: "L", es: "D" },
  semRecentes: { pt: "Sem partidas recentes", en: "No recent matches", es: "Sin partidas recientes" },
  ultimasAria: { pt: "Últimas partidas: {lista}", en: "Recent matches: {lista}", es: "Últimas partidas: {lista}" },
  offline: { pt: "Offline", en: "Offline", es: "Desconectada" },
  buscandoPartida: { pt: "Buscando partida", en: "Searching for a match", es: "Buscando partida" },
  proxima: { pt: "Próxima partida em {s} s", en: "Next match in {s} s", es: "Próxima partida en {s} s" },
  pronta: { pt: "Pronta, entra na fila sozinha", en: "Ready, joins the queue on its own", es: "Lista, entra en la cola sola" },
  parada: { pt: "Parada", en: "Stopped", es: "Detenida" },
  buscando: { pt: "Buscando", en: "Searching", es: "Buscando" },
  naFila: { pt: " · {n} na fila", en: " · {n} in queue", es: " · {n} en la cola" },
  carregandoRank: { pt: "Carregando o rank…", en: "Loading rank…", es: "Cargando el rango…" },
  naoClassificado: { pt: "Não classificado", en: "Unranked", es: "Sin clasificar" },
  escudoAtivo: { pt: "Escudo ativo", en: "Shield active", es: "Escudo activo" },
  posicionamento: { pt: "Posicionamento {a}/{b}", en: "Placement {a}/{b}", es: "Posicionamiento {a}/{b}" },
  progressoDiv: { pt: "Progresso na divisão", en: "Division progress", es: "Progreso en la división" },
  dessaSessao: { pt: "Desta sessão", en: "This session", es: "De esta sesión" },
  equipePvp: { pt: "Equipe de PVP", en: "PvP team", es: "Equipo de PvP" },
  saiu: { pt: "Pokémon que saiu da conta", en: "Pokémon no longer on the account", es: "Pokémon que salió de la cuenta" },
  abrirFicha: { pt: "Abrir a ficha de {nome}", en: "Open {nome}'s sheet", es: "Abrir la ficha de {nome}" },
  verFicha: { pt: "{nome} Nv {nv}{shiny}: ver ficha", en: "{nome} Lv {nv}{shiny}: view sheet", es: "{nome} Nv {nv}{shiny}: ver ficha" },
  editarDe: { pt: "Editar a equipe de {nick}", en: "Edit {nick}'s team", es: "Editar el equipo de {nick}" },
  montarDe: { pt: "Montar a equipe de {nick}", en: "Build {nick}'s team", es: "Armar el equipo de {nick}" },
  editarTab: { pt: "Editar a equipe no tabuleiro", en: "Edit the team on the board", es: "Editar el equipo en el tablero" },
  montarTab: { pt: "Montar a equipe no tabuleiro", en: "Build the team on the board", es: "Armar el equipo en el tablero" },
  precisaOnline: { pt: "A conta precisa estar online", en: "The account must be online", es: "La cuenta debe estar en línea" },
  nv: { pt: "Nv", en: "Lv", es: "Nv" },
  cancelar: { pt: "Cancelar", en: "Cancel", es: "Cancelar" },
  procurar: { pt: "Procurar", en: "Search", es: "Buscar" },
  filaAutoTitle: { pt: "Fila automática: entra na fila sozinha sempre que puder", en: "Auto queue: joins the queue on its own whenever it can", es: "Cola automática: entra en la cola sola siempre que pueda" },
  auto: { pt: "Auto", en: "Auto", es: "Auto" },
  filaAutoDe: { pt: "Fila automática de {nick}", en: "Auto queue for {nick}", es: "Cola automática de {nick}" },
  recolherDe: { pt: "Recolher detalhes de {nick}", en: "Hide {nick}'s details", es: "Ocultar detalles de {nick}" },
  maisDe: { pt: "Mais detalhes de {nick}", en: "More details for {nick}", es: "Más detalles de {nick}" },
  nativeAuto: { pt: "A fila automática do próprio jogo (VIP) está ligada: ela faz o serviço.", en: "The game's own auto queue (VIP) is on: it does the job.", es: "La cola automática del propio juego (VIP) está activada: ella hace el trabajo." },
  pontos: { pt: "Pontos", en: "Points", es: "Puntos" },
  pico: { pt: " · pico {n}", en: " · peak {n}", es: " · pico {n}" },
  proximaDiv: { pt: "Próxima divisão", en: "Next division", es: "Próxima división" },
  faltam: { pt: "faltam {n} PR", en: "{n} PR to go", es: "faltan {n} PR" },
  posicao: { pt: "Posição", en: "Position", es: "Posición" },
  deTotal: { pt: " de {n}", en: " of {n}", es: " de {n}" },
  escudo: { pt: "Escudo", en: "Shield", es: "Escudo" },
  escudoSim: { pt: "Ativo: a próxima derrota não derruba de faixa", en: "Active: your next loss won't drop your tier", es: "Activo: la próxima derrota no te baja de liga" },
  nao: { pt: "Não", en: "No", es: "No" },
  partidasSessao: { pt: "Partidas desta sessão", en: "Matches this session", es: "Partidas de esta sesión" },
  ultimas: { pt: "Últimas partidas", en: "Recent matches", es: "Últimas partidas" },
  semDados: { pt: "Sem dados de rank ainda.", en: "No rank data yet.", es: "Aún no hay datos de rango." },
  falharam: {
    pt: (v: { f: number; n: number }) => `${v.f} de ${v.n} ${v.n === 1 ? "conta falhou" : "contas falharam"}.`,
    en: (v: { f: number; n: number }) => `${v.f} of ${v.n} ${v.n === 1 ? "account failed" : "accounts failed"}.`,
    es: (v: { f: number; n: number }) => `${v.f} de ${v.n} ${v.n === 1 ? "cuenta falló" : "cuentas fallaron"}.`,
  },
  filtrar: { pt: "Filtrar contas", en: "Filter accounts", es: "Filtrar cuentas" },
  todas: { pt: "Todas {n}", en: "All {n}", es: "Todas {n}" },
  naFilaN: { pt: "Na fila {n}", en: "In queue {n}", es: "En cola {n}" },
  paradasN: { pt: "Paradas {n}", en: "Stopped {n}", es: "Detenidas {n}" },
  atencaoN: { pt: "Atenção {n}", en: "Attention {n}", es: "Atención {n}" },
  procurarTodasTitle: { pt: "Coloca na fila todas as contas prontas", en: "Queues every ready account", es: "Pone en la cola todas las cuentas listas" },
  procurarTodas: { pt: "Procurar em todas", en: "Search on all", es: "Buscar en todas" },
  cancelarTodasTitle: { pt: "Cancela a busca de todas as contas na fila", en: "Cancels the search for every queued account", es: "Cancela la búsqueda de todas las cuentas en la cola" },
  cancelarBuscas: { pt: "Cancelar buscas", en: "Cancel searches", es: "Cancelar búsquedas" },
  autoTodas: { pt: "Automática em todas", en: "Auto on all", es: "Automática en todas" },
  autoTodasAria: { pt: "Fila automática em todas as contas", en: "Auto queue on all accounts", es: "Cola automática en todas las cuentas" },
  contasPvp: { pt: "Contas no PVP", en: "PvP accounts", es: "Cuentas en PvP" },
  conta: { pt: "Conta", en: "Account", es: "Cuenta" },
  rank: { pt: "Rank", en: "Rank", es: "Rango" },
  desempenho: { pt: "Desempenho", en: "Performance", es: "Rendimiento" },
  equipe: { pt: "Equipe", en: "Team", es: "Equipo" },
  fila: { pt: "Fila", en: "Queue", es: "Cola" },
  nenhumaFiltro: { pt: "Nenhuma conta neste filtro.", en: "No accounts in this filter.", es: "Ninguna cuenta en este filtro." },
  resumo: { pt: "Resumo do PVP", en: "PvP summary", es: "Resumen del PvP" },
  naFilaKpi: { pt: "Na fila", en: "In queue", es: "En cola" },
  emAuto: { pt: "{a} em automática · {o} online", en: "{a} on auto · {o} online", es: "{a} en automática · {o} en línea" },
  sessao: { pt: "Sessão", en: "Session", es: "Sesión" },
  pctVitorias: { pt: "{n}% de vitórias", en: "{n}% wins", es: "{n}% de victorias" },
  nenhumaPartida: { pt: "nenhuma partida ainda", en: "no matches yet", es: "ninguna partida aún" },
  melhorRank: { pt: "Melhor rank", en: "Best rank", es: "Mejor rango" },
  ninguem: { pt: "ninguém classificado", en: "no one ranked", es: "nadie clasificado" },
  atencao: { pt: "Atenção", en: "Attention", es: "Atención" },
  tudoCerto: { pt: "tudo certo", en: "all good", es: "todo bien" },
  falhaTabela: { pt: "Falha ao ler a tabela", en: "Failed to load the ranking", es: "Error al leer la clasificación" },
  tabelaPvp: { pt: "Tabela do PVP", en: "PvP ranking", es: "Clasificación del PvP" },
  top1000: { pt: "Top 1.000 da semana", en: "Top 1,000 of the week", es: "Top 1.000 de la semana" },
  pagAnterior: { pt: "Página anterior", en: "Previous page", es: "Página anterior" },
  proxPagina: { pt: "Próxima página", en: "Next page", es: "Página siguiente" },
  faixaPag: {
    pt: (v: { a: number; b: number }) => `${v.a}º ao ${v.b}º`,
    en: (v: { a: number; b: number }) => `${v.a} to ${v.b}`,
    es: (v: { a: number; b: number }) => `${v.a}.º al ${v.b}.º`,
  },
  jogador: { pt: "Jogador", en: "Player", es: "Jugador" },
  faixa: { pt: "Faixa", en: "Tier", es: "Liga" },
  vd: { pt: "V / D", en: "W / L", es: "V / D" },
  voce: { pt: "você", en: "you", es: "tú" },
  carregandoTabela: { pt: "Carregando a tabela…", en: "Loading ranking…", es: "Cargando la clasificación…" },
  suasNaTabela: { pt: "Suas contas na tabela", en: "Your accounts in the ranking", es: "Tus cuentas en la clasificación" },
  suasContas: { pt: "Suas contas", en: "Your accounts", es: "Tus cuentas" },
  toqueIr: { pt: "Toque para ir à página da conta (só o Top 1.000 aparece na tabela).", en: "Tap to go to the account's page (only the Top 1,000 shows in the ranking).", es: "Toca para ir a la página de la cuenta (solo el Top 1.000 aparece en la clasificación)." },
  emPosicionamento: { pt: "em posicionamento", en: "in placement", es: "en posicionamiento" },
  nenhumaRank: { pt: "Nenhuma conta com rank ainda.", en: "No ranked accounts yet.", es: "Ninguna cuenta con rango aún." },
  secao: { pt: "Seção do PVP", en: "PvP section", es: "Sección del PvP" },
  carregandoPvp: { pt: "Carregando o PVP…", en: "Loading PvP…", es: "Cargando el PvP…" },
  nenhumaConectada: { pt: "Nenhuma conta conectada.", en: "No accounts connected.", es: "Ninguna cuenta conectada." },
  prTip: {
    pt: "PR = Pontos de Rank. Sobe com vitórias e define sua faixa e posição na tabela.",
    en: "PR = Rank Points. Goes up with wins and sets your tier and ranking position.",
    es: "PR = Puntos de Rango. Sube con victorias y define tu liga y posición en la clasificación.",
  },
  prLegend: {
    pt: "PR = Pontos de Rank (sobe com vitórias e define sua faixa).",
    en: "PR = Rank Points (goes up with wins and sets your tier).",
    es: "PR = Puntos de Rango (sube con victorias y define tu liga).",
  },
});

/** Relógio de 1 s para as contagens (tempo na fila, espera entre partidas). */
function useTick(active: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!active) return;
    const i = setInterval(() => set((n) => n + 1), 1000);
    return () => clearInterval(i);
  }, [active]);
}

function Switch({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-40"
      style={{ borderColor: on ? VIOLET : "rgb(var(--line))", background: on ? "rgba(182,107,255,.35)" : "rgb(var(--tile))" }}
    >
      <span
        className="absolute left-0.5 top-0.5 size-4 rounded-full transition-transform duration-200"
        style={{ background: on ? VIOLET : "rgb(var(--mute))", transform: on ? "translateX(20px)" : "none" }}
      />
    </button>
  );
}

function Emblem({ tier, size }: { tier: string; size: number }) {
  const [broken, setBroken] = useState(false);
  const color = TIER_COLOR[tier] ?? "#8f96ad";
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full border bg-tile"
      style={{ width: size, height: size, borderColor: color }}
    >
      {broken ? (
        <Trophy className="size-1/2" style={{ color }} aria-hidden />
      ) : (
        <img src={rankIcon(tier)} alt={tierName(tier)} width={size - 8} height={size - 8} className="object-contain" onError={() => setBroken(true)} />
      )}
    </span>
  );
}

function Chip({ match }: { match: PvpMatch }) {
  const t = useT();
  return (
    <span
      title={t(M.contra, { res: t(match.won ? M.vitoria : M.derrota), nick: match.opponent })}
      className={`tnum inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${match.won ? "bg-success/10 text-success" : "bg-danger/10 text-danger"}`}
    >
      {t(match.won ? M.v : M.d)}
      <span className="font-medium opacity-80">{signed(match.delta)}</span>
    </span>
  );
}

/** Forma recente: um quadradinho por partida (mais nova à esquerda). */
function Form({ matches, max = 8 }: { matches: PvpMatch[]; max?: number }) {
  const t = useT();
  if (!matches.length) return <span className="text-xs text-mute">{t(M.semRecentes)}</span>;
  const list = matches.slice(0, max);
  return (
    <span className="flex gap-0.5" aria-label={t(M.ultimasAria, { lista: list.map((m) => t(m.won ? M.v : M.d)).join(" ") })}>
      {list.map((m, i) => (
        <span
          key={`${m.id}-${i}`}
          title={t(M.contraPr, { res: t(m.won ? M.vitoria : M.derrota), nick: m.opponent, d: signed(m.delta) })}
          className={`flex size-4 items-center justify-center rounded-[4px] text-[9px] font-bold leading-none ${m.won ? "bg-success/20 text-success" : "bg-danger/20 text-danger"}`}
        >
          {t(m.won ? M.v : M.d)}
        </span>
      ))}
    </span>
  );
}

type Tone = "queue" | "ok" | "wait" | "off" | "bad";
function statusOf(a: PvpAccount): { tone: Tone; text: string } {
  if (!a.online) return { tone: "off", text: tr(M.offline) };
  if (a.queue.on) return { tone: "queue", text: tr(M.buscandoPartida) };
  if (a.blockerText && a.blocker !== "offline") return { tone: "bad", text: a.blockerText };
  if (a.queue.waitMs > 0) return { tone: "wait", text: tr(M.proxima, { s: Math.ceil(a.queue.waitMs / 1000) }) };
  if (a.auto) return { tone: "ok", text: tr(M.pronta) };
  return { tone: "wait", text: tr(M.parada) };
}
const TONE_COLOR: Record<Tone, string> = {
  queue: VIOLET,
  ok: "rgb(var(--success))",
  wait: "rgb(var(--mute))",
  off: "rgb(var(--line-strong))",
  bad: "rgb(var(--danger))",
};

function StatusLine({ a }: { a: PvpAccount }) {
  const t = useT();
  const queued = a.queue.on;
  useTick(queued || a.queue.waitMs > 0);
  const s = statusOf(a);
  if (s.tone === "queue") {
    const ms = a.queue.since ? Math.max(0, serverNow() - a.queue.since) : 0;
    return (
      <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold" style={{ color: VIOLET }}>
        <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
        <span className="leading-snug">
          {t(M.buscando)} <span className="tnum">{clockMs(ms)}</span>
          {a.queue.size > 0 && <span className="font-medium text-mute">{t(M.naFila, { n: pt.format(a.queue.size) })}</span>}
        </span>
      </span>
    );
  }
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 text-xs font-semibold ${s.tone === "bad" ? "text-danger" : s.tone === "ok" ? "text-success" : "text-mute"}`}>
      <span className="size-2 shrink-0 rounded-full" style={{ background: TONE_COLOR[s.tone] }} aria-hidden />
      <span className="leading-snug">{s.text}</span>
    </span>
  );
}

function RankCell({ a }: { a: PvpAccount }) {
  const t = useT();
  const r = a.rank;
  if (!r) return <span className="text-sm text-mute">{t(M.carregandoRank)}</span>;
  const placing = r.partidas < PLACEMENT_MATCHES;
  const color = TIER_COLOR[r.tierId] ?? "#8f96ad";
  const pct = placing ? (r.partidas / PLACEMENT_MATCHES) * 100 : r.progresso == null ? 100 : Math.round(r.progresso * 100);
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <Emblem tier={placing ? "bronze" : r.tierId} size={44} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-1.5">
          <span className="truncate font-display text-sm font-bold leading-tight" style={{ color: placing ? undefined : color }}>
            {placing ? t(M.naoClassificado) : rankLabel(r)}
          </span>
          {(r.escudo ?? 0) > 0 && (
            <Shield className="size-3 shrink-0 self-center text-mute" aria-label={t(M.escudoAtivo)} />
          )}
        </div>
        <div className="tnum truncate text-xs text-mute">
          {placing ? (
            t(M.posicionamento, { a: r.partidas, b: PLACEMENT_MATCHES })
          ) : (
            <>
              <b className="text-fg">{pt.format(r.pontos)}</b> PR{a.position ? ` · #${pt.format(a.position)}` : ""}
            </>
          )}
        </div>
        <div className="mt-1 h-1 overflow-hidden rounded-full bg-tile" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t(M.progressoDiv)}>
          <motion.div className="h-full rounded-full" style={{ background: placing ? VIOLET : color }} initial={false} animate={{ width: `${pct}%` }} transition={{ duration: 0.5, ease: EASE }} />
        </div>
      </div>
    </div>
  );
}

function PerfCell({ a, recent }: { a: PvpAccount; recent: PvpMatch[] }) {
  const t = useT();
  const r = a.rank;
  const total = r ? r.vitorias + r.derrotas : 0;
  const rate = total && r ? Math.round((r.vitorias / total) * 100) : null;
  const s = a.session;
  return (
    <div className="min-w-0 space-y-1">
      <div className="tnum flex flex-wrap items-baseline gap-x-2 text-xs text-mute">
        <span className="font-display text-sm font-bold text-fg">{rate == null ? "—" : fmtPct(rate, 0)}</span>
        {r && (
          <span>
            <b className="text-success">{pt.format(r.vitorias)}{t(M.v)}</b> <b className="text-danger">{pt.format(r.derrotas)}{t(M.d)}</b>
          </span>
        )}
        {s.matches.length > 0 && (
          <span title={t(M.dessaSessao)} className={s.delta >= 0 ? "text-success" : "text-danger"}>
            {signed(s.delta)} PR
          </span>
        )}
      </div>
      <Form matches={recent} />
    </div>
  );
}

function TeamCell({ a, onEdit, onSheet }: { a: PvpAccount; onEdit: () => void; onSheet: (id: number) => void }) {
  const t = useT();
  const slots = Array.from({ length: TEAM_MAX }, (_, i) => a.team[i] ?? null);
  return (
    <div className="flex min-w-0 items-center gap-1">
      <ul className="grid min-w-0 flex-1 grid-cols-5 gap-1 md:flex md:flex-none" aria-label={t(M.equipePvp)}>
        {slots.map((p, i) => (
          <li key={p ? p.id : `vazio-${i}`} className="min-w-0">
            {p ? (
              <button
                type="button"
                disabled={p.missing}
                onClick={() => onSheet(p.id)}
                aria-label={p.missing ? t(M.saiu) : t(M.abrirFicha, { nome: p.name })}
                title={p.missing ? t(M.saiu) : t(M.verFicha, { nome: p.name, nv: p.level, shiny: p.shiny ? " (shiny)" : "" })}
                className="tile relative flex h-11 md:h-10 w-full items-center justify-center overflow-hidden transition-colors hover:bg-raised disabled:cursor-default disabled:hover:bg-tile md:w-10"
              >
                {p.missing ? <span className="text-mute">?</span> : <PokemonSprite looktype={p.looktype} size={36} />}
                {!p.missing && p.level != null && (
                  <span className="tnum absolute bottom-0 right-0.5 text-[9px] font-semibold leading-none text-mute">{p.level}</span>
                )}
              </button>
            ) : (
              <span className="flex h-11 md:h-10 w-full rounded-[8px] border border-dashed border-line md:w-10" aria-hidden />
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn size-9 shrink-0 !p-0"
        onClick={onEdit}
        disabled={!a.online}
        aria-label={a.team.length ? t(M.editarDe, { nick: a.nick }) : t(M.montarDe, { nick: a.nick })}
        title={a.online ? (a.team.length ? t(M.editarTab) : t(M.montarTab)) : t(M.precisaOnline)}
      >
        <Pencil className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Colunas da lista de contas em telas largas; cada linha usa subgrid, então "Equipe" e "Fila" se alinham entre as linhas. */
const LIST_GRID = "xl:grid xl:grid-cols-[minmax(13.5rem,1.4fr)_minmax(10rem,1.05fr)_minmax(7.5rem,.85fr)_auto_auto] xl:gap-x-3";
const ROW_SUB = "xl:col-span-full xl:grid-cols-subgrid";

function AccountRow({ a, onChanged }: { a: PvpAccount; onChanged: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [sheet, setSheet] = useState<number | null>(null);
  const recent = useMemo(() => (a.session.matches.length ? a.session.matches : a.history.slice(0, 8)), [a]);
  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      setBusy(true);
      setErr("");
      try {
        await fn();
        onChanged();
      } catch (e) {
        setErr(errText(e));
      } finally {
        setBusy(false);
      }
    },
    [onChanged],
  );
  const inQueue = a.queue.on;
  const canQueue = a.online && !a.blocker;
  const r = a.rank;
  const placed = r && r.partidas >= PLACEMENT_MATCHES;
  return (
    <li
      className={`grid grid-cols-2 items-center gap-x-3 md:grid-cols-[minmax(0,1fr)_minmax(0,.8fr)_auto] md:gap-x-5 gap-y-3 border-t border-line p-3 sm:p-4 xl:py-3 [&:nth-child(2)]:border-t-0 xl:[&:nth-child(2)]:border-t ${ROW_SUB}`}
      style={{ boxShadow: `inset 3px 0 0 ${inQueue ? VIOLET : "transparent"}` }}
    >
      <div className={`col-span-2 flex min-w-0 items-center gap-2 md:col-span-full xl:col-span-1 xl:flex-col xl:items-start xl:gap-0.5`}>
        <div className="flex min-w-0 flex-1 items-center gap-1.5 xl:w-full xl:flex-none">
          <h3 className="truncate text-base font-bold leading-tight">{a.nick}</h3>
          {a.vip && <span className="shrink-0 rounded-full bg-brand/10 px-1.5 py-0.5 text-[10px] font-semibold text-brand">VIP</span>}
          <span className="tnum shrink-0 text-xs text-mute">{t(M.nv)} {pt.format(a.level)}</span>
        </div>
        <div className="flex min-w-0 shrink items-center gap-1 xl:w-full">
          <StatusLine a={a} />
        </div>
      </div>

      <div className="col-span-2 min-w-0 sm:col-span-1">
        <RankCell a={a} />
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <PerfCell a={a} recent={recent} />
      </div>

      <div className="col-span-2 min-w-0 md:col-span-1">
        <TeamCell a={a} onEdit={() => setEditing(true)} onSheet={setSheet} />
      </div>

      <div className="col-span-2 flex min-w-0 items-center gap-2 md:col-span-full md:justify-end xl:col-span-1 xl:justify-start">
        <button
          type="button"
          className="btn min-w-0 flex-1 md:min-w-[7.5rem] md:flex-none"
          disabled={busy || (!inQueue && !canQueue)}
          onClick={() => run(() => pvpApi.queue(a.id, inQueue ? "leave" : "enter"))}
          style={inQueue ? undefined : canQueue ? { borderColor: "rgba(182,107,255,.45)", color: VIOLET, background: "rgba(182,107,255,.1)" } : undefined}
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : inQueue ? <Square className="size-3.5" aria-hidden /> : <Swords className="size-4" aria-hidden />}
          <span className="truncate">{inQueue ? t(M.cancelar) : t(M.procurar)}</span>
        </button>
        <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-xs font-semibold text-mute" title={t(M.filaAutoTitle)}>
          <span>{t(M.auto)}</span>
          <Switch on={a.auto} label={t(M.filaAutoDe, { nick: a.nick })} disabled={busy} onChange={(v) => void run(() => pvpApi.auto(a.id, v))} />
        </label>
        <button
          type="button"
          className="btn size-9 shrink-0 !p-0"
          aria-expanded={open}
          aria-label={open ? t(M.recolherDe, { nick: a.nick }) : t(M.maisDe, { nick: a.nick })}
          onClick={() => setOpen((o) => !o)}
        >
          <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>

      {(a.nativeAuto || err || a.refusal) && (
        <div className="col-span-full space-y-1.5">
          {a.nativeAuto && <p className="text-xs text-mute">{t(M.nativeAuto)}</p>}
          {(err || a.refusal) && (
            <p className="flex items-start gap-1.5 rounded-md bg-danger/10 px-2 py-1 text-xs text-danger" role="alert">
              <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
              {err || a.refusal?.msg}
            </p>
          )}
        </div>
      )}

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="det"
            className="col-span-full min-w-0 overflow-hidden"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE }}
          >
            <div className="space-y-2.5 rounded-lg bg-tile p-2.5 sm:p-3">
              {r && (
                <dl className="tnum grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-4">
                  <div><dt className="text-mute">{t(M.pontos)}</dt><dd className="font-semibold">{pt.format(r.pontos)} PR{r.pico && r.pico > r.pontos ? <span className="font-normal text-mute">{t(M.pico, { n: pt.format(r.pico) })}</span> : null}</dd></div>
                  <div><dt className="text-mute">{t(M.proximaDiv)}</dt><dd className="font-semibold">{placed && r.ate != null && r.ate > r.pontos ? t(M.faltam, { n: pt.format(r.ate - r.pontos) }) : "—"}</dd></div>
                  <div><dt className="text-mute">{t(M.posicao)}</dt><dd className="font-semibold">{a.position ? `#${pt.format(a.position)}` : "—"}{a.totalRanked ? <span className="font-normal text-mute">{t(M.deTotal, { n: pt.format(a.totalRanked) })}</span> : null}</dd></div>
                  <div><dt className="text-mute">{t(M.escudo)}</dt><dd className="font-semibold">{(r.escudo ?? 0) > 0 ? t(M.escudoSim) : t(M.nao)}</dd></div>
                </dl>
              )}
              {recent.length > 0 && (
                <div className="min-w-0">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-xs text-mute">
                    <span>{a.session.matches.length ? t(M.partidasSessao) : t(M.ultimas)}</span>
                    {a.session.matches.length > 0 && (
                      <span className="tnum font-semibold">
                        <b className="text-success">{a.session.wins}{t(M.v)}</b> / <b className="text-danger">{a.session.losses}{t(M.d)}</b> · {signed(a.session.delta)} PR
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {recent.slice(0, 60).map((m, i) => (
                      <Chip key={`${m.id}-${i}`} match={m} />
                    ))}
                  </div>
                </div>
              )}
              {!r && !recent.length && <p className="text-xs text-mute">{t(M.semDados)}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {createPortal(
        <AnimatePresence>
          {editing && <PvpTeamEditor account={a.id} nick={a.nick} levelMin={a.levelMin} onClose={() => setEditing(false)} onSaved={onChanged} />}
          {sheet != null && <PokemonSheet source={{ kind: "own", account: a.id, id: sheet }} onClose={() => setSheet(null)} />}
        </AnimatePresence>,
        document.body,
      )}
    </li>
  );
}

// ------------------------------------------------------------------ contas
type Filter = "all" | "queue" | "idle" | "alert";
const needsAttention = (a: PvpAccount) => !a.online || !!a.blocker || !!a.refusal;

function AccountsPanel({ accounts, refresh }: { accounts: PvpAccount[]; refresh: () => Promise<void> }) {
  const t = useT();
  const [filter, setFilter] = usePref<Filter>("pvp.contas.filtro", ["all", "queue", "idle", "alert"], "all");
  const [bulkBusy, setBulkBusy] = useState<"" | "auto" | "enter" | "leave">("");
  const [bulkMsg, setBulkMsg] = useState("");
  const autoOn = accounts.filter((a) => a.auto).length;
  const allOn = accounts.length > 0 && autoOn === accounts.length;
  const canEnter = accounts.filter((a) => !a.queue.on && a.online && !a.blocker);
  const inQueue = accounts.filter((a) => a.queue.on);
  const counts = {
    all: accounts.length,
    queue: inQueue.length,
    idle: accounts.filter((a) => a.online && !a.queue.on).length,
    alert: accounts.filter(needsAttention).length,
  };
  const shown = accounts.filter((a) =>
    filter === "queue" ? a.queue.on : filter === "idle" ? a.online && !a.queue.on : filter === "alert" ? needsAttention(a) : true,
  );

  const bulkAuto = async (on: boolean) => {
    setBulkBusy("auto");
    setBulkMsg("");
    try {
      await pvpApi.autoAll(on);
    } catch (e) {
      setBulkMsg(errText(e));
    } finally {
      await refresh();
      setBulkBusy("");
    }
  };
  const bulkQueue = async (action: "enter" | "leave") => {
    const targets = action === "enter" ? canEnter : inQueue;
    if (!targets.length) return;
    setBulkBusy(action);
    setBulkMsg("");
    const res = await Promise.allSettled(targets.map((a) => pvpApi.queue(a.id, action)));
    const failed = res.filter((x) => x.status === "rejected").length;
    if (failed) setBulkMsg(t(M.falharam, { f: failed, n: targets.length }));
    await refresh();
    setBulkBusy("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <Seg
          label={t(M.filtrar)}
          value={filter}
          onChange={setFilter}
          options={[
            { id: "all", label: t(M.todas, { n: counts.all }) },
            { id: "queue", label: t(M.naFilaN, { n: counts.queue }) },
            { id: "idle", label: t(M.paradasN, { n: counts.idle }) },
            { id: "alert", label: t(M.atencaoN, { n: counts.alert }) },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn flex-1 sm:flex-none" disabled={!!bulkBusy || !canEnter.length} onClick={() => void bulkQueue("enter")} title={t(M.procurarTodasTitle)}>
            {bulkBusy === "enter" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-3.5" aria-hidden />}
            {t(M.procurarTodas)}{canEnter.length ? <span className="tnum text-mute">{canEnter.length}</span> : null}
          </button>
          <button type="button" className="btn flex-1 sm:flex-none" disabled={!!bulkBusy || !inQueue.length} onClick={() => void bulkQueue("leave")} title={t(M.cancelarTodasTitle)}>
            {bulkBusy === "leave" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Square className="size-3.5" aria-hidden />}
            {t(M.cancelarBuscas)}
          </button>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-line px-3 text-xs font-semibold sm:text-sm">
            <Zap className="size-3.5 shrink-0" style={{ color: VIOLET }} aria-hidden />
            <span>{t(M.autoTodas)}</span>
            <span className="tnum text-mute">{autoOn}/{accounts.length}</span>
            <Switch on={allOn} label={t(M.autoTodasAria)} disabled={!!bulkBusy || accounts.length === 0} onChange={(v) => void bulkAuto(v)} />
          </label>
        </div>
      </div>
      {bulkMsg && <p className="rounded-md bg-danger/10 px-3 py-1.5 text-xs text-danger" role="alert">{bulkMsg}</p>}

      <section className="card overflow-hidden" aria-label={t(M.contasPvp)}>
        {shown.length ? (
          <ul className={LIST_GRID}>
            <li className={`hidden bg-tile/60 px-4 py-2 text-xs font-semibold text-mute xl:grid ${ROW_SUB}`} aria-hidden>
              <span>{t(M.conta)}</span>
              <span>{t(M.rank)}</span>
              <span>{t(M.desempenho)}</span>
              <span>{t(M.equipe)}</span>
              <span>{t(M.fila)}</span>
            </li>
            {shown.map((a) => (
              <AccountRow key={a.id} a={a} onChanged={refresh} />
            ))}
          </ul>
        ) : (
          <p className="p-6 text-center text-sm text-mute">{t(M.nenhumaFiltro)}</p>
        )}
      </section>
      <p className="px-1 text-xs text-mute">{t(M.prLegend)}</p>
    </div>
  );
}

// ------------------------------------------------------------------ resumo
function Kpi({ label, children, hint, icon }: { label: string; children: React.ReactNode; hint?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="tile flex min-w-0 items-center gap-2.5 px-3 py-2.5">
      {icon}
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-mute">{label}</p>
        <div className="tnum truncate font-display text-lg font-bold leading-tight">{children}</div>
        {hint && <p className="tnum break-words text-[11px] leading-snug text-mute">{hint}</p>}
      </div>
    </div>
  );
}

function Summary({ accounts, onTab }: { accounts: PvpAccount[]; onTab: (t: PvpTab) => void }) {
  const t = useT();
  const n = accounts.length;
  const queued = accounts.filter((a) => a.queue.on).length;
  const autoOn = accounts.filter((a) => a.auto).length;
  const online = accounts.filter((a) => a.online).length;
  const wins = accounts.reduce((s, a) => s + a.session.wins, 0);
  const losses = accounts.reduce((s, a) => s + a.session.losses, 0);
  const delta = accounts.reduce((s, a) => s + a.session.delta, 0);
  const best = accounts
    .filter((a) => a.rank && a.rank.partidas >= PLACEMENT_MATCHES)
    .sort((x, y) => (y.rank?.pontos ?? 0) - (x.rank?.pontos ?? 0))[0];
  const iconBox = (node: React.ReactNode, color = VIOLET) => (
    <span className="flex size-9 shrink-0 items-center justify-center rounded-full" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>
      {node}
    </span>
  );
  return (
    <section className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 2xl:grid-cols-6" aria-label={t(M.resumo)} aria-live="polite">
      <Kpi label={t(M.naFilaKpi)} hint={t(M.emAuto, { a: autoOn, o: online })} icon={iconBox(<Swords className="size-4" aria-hidden />)}>
        {queued}<span className="text-sm font-semibold text-mute">/{n}</span>
      </Kpi>
      <Kpi
        label={t(M.sessao)}
        hint={wins + losses ? t(M.pctVitorias, { n: Math.round((wins / (wins + losses)) * 100) }) : t(M.nenhumaPartida)}
        icon={iconBox(<Zap className="size-4" aria-hidden />, delta >= 0 ? "rgb(var(--success))" : "rgb(var(--danger))")}
      >
        <span className="text-success">{wins}{t(M.v)}</span> <span className="text-danger">{losses}{t(M.d)}</span>{" "}
        <span className={`text-sm ${delta >= 0 ? "text-success" : "text-danger"}`}>{signed(delta)}</span>
      </Kpi>
      <Kpi
        label={t(M.melhorRank)}
        hint={best ? `${best.nick} · ${pt.format(best.rank?.pontos ?? 0)} PR${best.position ? ` · #${pt.format(best.position)}` : ""}` : t(M.ninguem)}
        icon={best?.rank ? <Emblem tier={best.rank.tierId} size={36} /> : iconBox(<Trophy className="size-4" aria-hidden />)}
      >
        <span style={{ color: best?.rank ? TIER_COLOR[best.rank.tierId] : undefined }}>{best?.rank ? rankLabel(best.rank) : "—"}</span>
      </Kpi>
      <Kpi
        label={t(M.atencao)}
        hint={accounts.filter(needsAttention).map((a) => a.nick).join(", ") || t(M.tudoCerto)}
        icon={iconBox(<CircleAlert className="size-4" aria-hidden />, accounts.some(needsAttention) ? "rgb(var(--danger))" : "rgb(var(--success))")}
      >
        {accounts.filter(needsAttention).length}
      </Kpi>
      <RewardClock kind="week" onOpen={() => onTab("semanal")} />
      <RewardClock kind="month" onOpen={() => onTab("mensal")} />
    </section>
  );
}

// ------------------------------------------------------------------ tabela
function Ladder({ accounts }: { accounts: PvpAccount[] }) {
  const t = useT();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<LadderPage | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const mine = useMemo(() => new Set(accounts.map((a) => a.nick.toLowerCase())), [accounts]);

  const load = useCallback(async (p: number, attempt = 0): Promise<void> => {
    setLoading(true);
    setErr("");
    try {
      setData(await pvpApi.ladder(p));
      setLoading(false);
    } catch (e) {
      // O painel pode ter acabado de subir ou o jogo demorou a responder: tenta mais duas vezes antes de mostrar o erro.
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 2500));
        return load(p, attempt + 1);
      }
      setErr(e instanceof Error ? e.message : tr(M.falhaTabela));
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load(page);
  }, [page, load]);

  const pages = data?.pages ?? 10;
  const ranked = accounts.filter((a) => a.rank).sort((x, y) => (x.position ?? 1e9) - (y.position ?? 1e9));
  return (
    <div className="grid gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section className="card min-w-0 p-3 sm:p-4" aria-label={t(M.tabelaPvp)}>
        <header className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="section-title flex items-center gap-2">
            <Trophy className="size-5" style={{ color: VIOLET }} aria-hidden /> {t(M.top1000)}
          </h3>
          <div className="flex items-center gap-1.5">
            <button type="button" className="btn" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)} aria-label={t(M.pagAnterior)}>
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="tnum min-w-24 text-center text-sm font-semibold text-mute">
              {loading && !data ? "…" : t(M.faixaPag, { a: (page - 1) * 100 + 1, b: page * 100 })}
            </span>
            <button type="button" className="btn" disabled={page >= pages || loading} onClick={() => setPage(page + 1)} aria-label={t(M.proxPagina)}>
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </header>
        {err && <p className="mb-2 rounded-md bg-danger/10 px-2 py-1 text-xs text-danger" role="alert">{err}</p>}
        <div className={`rounded-lg border border-line transition-opacity lg:max-h-[34rem] lg:overflow-y-auto ${loading && data ? "opacity-60" : ""}`}>
          <table className="w-full text-sm">
            <thead className="bg-tile text-left text-xs text-mute lg:sticky lg:top-0">
              <tr>
                <th className="px-2 py-1.5 font-semibold">#</th>
                <th className="px-2 py-1.5 font-semibold">{t(M.jogador)}</th>
                <th className="hidden px-2 py-1.5 font-semibold sm:table-cell">{t(M.faixa)}</th>
                <th className="px-2 py-1.5 text-right font-semibold"><AbbrTip label="PR" text={t(M.prTip)} /></th>
                <th className="hidden px-2 py-1.5 text-right font-semibold sm:table-cell">{t(M.vd)}</th>
              </tr>
            </thead>
            <tbody>
              {(data?.rows ?? []).map((r) => {
                const me = mine.has(r.nick.toLowerCase());
                return (
                  <tr key={r.pos} className={`border-t border-line ${me ? "bg-[#b66bff]/10" : ""}`}>
                    <td className="tnum px-2 py-1 text-mute">{r.pos}</td>
                    <td className="px-2 py-1 font-semibold" style={me ? { color: VIOLET } : undefined}>
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate">{r.nick}</span>
                        {me && <span className="shrink-0 rounded-full bg-[#b66bff]/15 px-1.5 py-0.5 text-[10px] font-medium">{t(M.voce)}</span>}
                      </span>
                    </td>
                    <td className="hidden px-2 py-1 sm:table-cell" style={{ color: TIER_COLOR[r.tier] }}>{tierName(r.tier)} {r.division}</td>
                    <td className="tnum px-2 py-1 text-right font-semibold text-fg">{pt.format(r.points)}</td>
                    <td className="tnum hidden px-2 py-1 text-right text-mute sm:table-cell">{pt.format(r.wins)} / {pt.format(r.losses)}</td>
                  </tr>
                );
              })}
              {!data && !err && (
                <tr><td colSpan={5} className="px-2 py-6 text-center text-mute">{t(M.carregandoTabela)}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-mute">{t(M.prLegend)}</p>
      </section>

      <aside className="card order-first h-fit p-3 sm:p-4 lg:order-none" aria-label={t(M.suasNaTabela)}>
        <h3 className="section-title">{t(M.suasContas)}</h3>
        <p className="mb-2 text-xs text-mute">{t(M.toqueIr)}</p>
        {ranked.length ? (
          <ul className="space-y-1">
            {ranked.map((a) => {
              const pos = a.position ?? 0;
              const target = pos >= 1 && pos <= pages * 100 ? Math.ceil(pos / 100) : null;
              const placing = (a.rank?.partidas ?? 0) < PLACEMENT_MATCHES;
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    disabled={!target}
                    onClick={() => target && setPage(target)}
                    aria-pressed={target === page}
                    data-on={target === page}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-tile disabled:cursor-default disabled:hover:bg-transparent data-[on=true]:bg-tile"
                  >
                    <Emblem tier={placing ? "bronze" : (a.rank?.tierId ?? "bronze")} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{a.nick}</span>
                      <span className="tnum block truncate text-xs text-mute">
                        {placing ? t(M.emPosicionamento) : `${pt.format(a.rank?.pontos ?? 0)} PR`}
                      </span>
                    </span>
                    <span className="tnum shrink-0 text-sm font-semibold" style={target ? { color: VIOLET } : undefined}>
                      {pos ? `#${pt.format(pos)}` : "—"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-mute">{t(M.nenhumaRank)}</p>
        )}
      </aside>
    </div>
  );
}

// -------------------------------------------------------------------- aba
type PvpTab = "contas" | "tabela" | "semanal" | "mensal";
const TABS: { id: PvpTab; label: StrMsg }[] = [
  { id: "contas", label: { pt: "Contas", en: "Accounts", es: "Cuentas" } },
  { id: "tabela", label: { pt: "Tabela semanal", en: "Weekly ranking", es: "Clasificación semanal" } },
  { id: "semanal", label: { pt: "Recompensas", en: "Rewards", es: "Recompensas" } },
  { id: "mensal", label: { pt: "Top mensal", en: "Monthly top", es: "Top mensual" } },
];

export function PvpView() {
  const t = useT();
  const { data, error, refresh } = usePvp();
  const accounts = data?.accounts ?? [];
  const [tab, setTab] = usePref<PvpTab>("pvp.aba", ["contas", "tabela", "semanal", "mensal"], "contas");

  return (
    <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
      <Summary accounts={accounts} onTab={setTab} />
      <Tabs id="pvp-tab" label={t(M.secao)} value={tab} onChange={setTab} options={TABS.map((o) => ({ id: o.id, label: t(o.label) }))} />

      {error && !data && <p className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger" role="alert">{error}</p>}
      {!data && !error && <p className="py-10 text-center text-mute">{t(M.carregandoPvp)}</p>}

      {data && (
        <Reveal key={tab} index={0} className="min-w-0">
          {tab === "contas" &&
            (accounts.length ? <AccountsPanel accounts={accounts} refresh={refresh} /> : <p className="card p-8 text-center text-mute">{t(M.nenhumaConectada)}</p>)}
          {tab === "tabela" && <Ladder accounts={accounts} />}
          {tab === "semanal" && <WeeklyPanel accounts={accounts} />}
          {tab === "mensal" && <MonthlyPanel accounts={accounts} />}
        </Reveal>
      )}
    </div>
  );
}
