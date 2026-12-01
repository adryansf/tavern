import { AlertTriangle, ArrowRight, ImageOff, Loader2, RotateCw, Volume2 } from "lucide-react";
import { memo, useMemo } from "react";
import { GameMark } from "@/components/GameSwitcher";
import { StatusPill } from "@/components/StatusPill";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { setCurrentGame, useGames, type GameInfo } from "@/lib/games";
import { goToTab } from "@/lib/nav";
import { classifyCoreAccount, countCore, countTabs, overviewTotals, type GameCount } from "@/lib/overview";
import { useAllBrowserGameTabs, useOverviewPreviews } from "@/lib/overviewData";
import { cpuLabel, memoryLabel, useResourceSnapshot } from "@/lib/resources";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import { isDesktop, type OtherTabInfo } from "@/lib/transport";
import type { AccountSnapshot } from "@/lib/types";
import { msgs, useT } from "@/lib/i18n";

const m = msgs({
  jogosAtivos: {
    pt: (v: { n: number }) => (v.n === 1 ? "1 jogo ativo" : `${v.n} jogos ativos`),
    en: (v: { n: number }) => (v.n === 1 ? "1 active game" : `${v.n} active games`),
    es: (v: { n: number }) => (v.n === 1 ? "1 juego activo" : `${v.n} juegos activos`),
  },
  contasAbertas: {
    pt: (v: { n: number }) => (v.n === 1 ? "1 conta aberta" : `${v.n} contas abertas`),
    en: (v: { n: number }) => (v.n === 1 ? "1 account open" : `${v.n} accounts open`),
    es: (v: { n: number }) => (v.n === 1 ? "1 cuenta abierta" : `${v.n} cuentas abiertas`),
  },
  precisamAcao: {
    pt: (v: { n: number }) => (v.n === 1 ? "1 precisa de ação" : `${v.n} precisam de ação`),
    en: (v: { n: number }) => (v.n === 1 ? "1 needs action" : `${v.n} need action`),
    es: (v: { n: number }) => (v.n === 1 ? "1 necesita acción" : `${v.n} necesitan acción`),
  },
  abertasDeTotal: { pt: "{open}/{total} abertas", en: "{open}/{total} open", es: "{open}/{total} abiertas" },
  abertas: {
    pt: (v: { n: number }) => (v.n === 1 ? "1 aberta" : `${v.n} abertas`),
    en: (v: { n: number }) => `${v.n} open`,
    es: (v: { n: number }) => (v.n === 1 ? "1 abierta" : `${v.n} abiertas`),
  },
  nenhumaConta: { pt: "Nenhuma conta aberta", en: "No accounts open", es: "No hay cuentas abiertas" },
  abrir: { pt: "Abrir", en: "Open", es: "Abrir" },
  abrirJogo: { pt: "Abrir {jogo}", en: "Open {jogo}", es: "Abrir {jogo}" },
  direta: { pt: "Direta", en: "Direct", es: "Directa" },
  navegador: { pt: "Navegador", en: "Browser", es: "Navegador" },
  naoAberta: { pt: "não aberta", en: "not opened", es: "no abierta" },
  conta: { pt: "Conta {n}", en: "Account {n}", es: "Cuenta {n}" },
  carregando: { pt: "Carregando", en: "Loading", es: "Cargando" },
  tocandoAudio: { pt: "Tocando áudio", en: "Playing audio", es: "Reproduciendo audio" },
  problema: { pt: "Página com problema", en: "Page has a problem", es: "Página con problema" },
  recarregar: { pt: "Recarregar", en: "Reload", es: "Recargar" },
  semMiniatura: {
    pt: "Abra o jogo uma vez para ver a miniatura",
    en: "Open the game once to see its preview",
    es: "Abre el juego una vez para ver la miniatura",
  },
  cpuNota: {
    pt: "A CPU é somada entre os núcleos e pode passar de 100%.",
    en: "CPU is summed across cores and can exceed 100%.",
    es: "La CPU se suma entre los núcleos y puede superar el 100 %.",
  },
  app: { pt: "Tavern", en: "Tavern", es: "Tavern" },
});

/** CPU/RAM de um jogo ou do app. Componente próprio: só ele re-renderiza a cada amostra (2 s). */
function Usage({ gameId, label, className = "" }: { gameId?: string; label?: string; className?: string }) {
  const t = useT();
  const snapshot = useResourceSnapshot();
  const usage = gameId ? snapshot?.games.find((g) => g.id === gameId) : snapshot?.app;
  if (!usage) return null;
  return (
    <span className={`tnum whitespace-nowrap text-xs text-mute ${className}`} title={t(m.cpuNota)}>
      {label && <>{label} · </>}CPU <span className="font-semibold text-fg">{cpuLabel(usage.cpuPercent)}</span> · RAM{" "}
      <span className="font-semibold text-fg">{memoryLabel(usage.memoryMb)}</span>
    </span>
  );
}

function Thumb({ src, className = "" }: { src: string | undefined; className?: string }) {
  const t = useT();
  return (
    <span className={`relative block aspect-video overflow-hidden rounded-well bg-tile ${className}`}>
      {src ? (
        <img src={src} alt="" className="size-full object-cover" draggable={false} />
      ) : (
        <span className="flex size-full items-center justify-center text-mute" title={t(m.semMiniatura)}>
          <ImageOff className="size-5" aria-hidden />
        </span>
      )}
    </span>
  );
}

function GameHeader({ game, summary, count }: { game: GameInfo; summary: string; count: GameCount }) {
  const t = useT();
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <GameMark game={game} className="size-8 text-sm" />
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-display text-base font-bold text-fg">{game.name}</h2>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-mute">
          <span className="tnum">{summary}</span>
          {count.action > 0 && (
            <span className="tnum inline-flex items-center gap-1 font-semibold text-danger">
              <span className="size-1.5 rounded-full bg-danger" aria-hidden />
              {t(m.precisamAcao, { n: count.action })}
            </span>
          )}
          <Usage gameId={game.id} />
        </div>
      </div>
      <button
        type="button"
        className="btn"
        aria-label={t(m.abrirJogo, { jogo: game.name })}
        onClick={() => {
          setCurrentGame(game.id);
          goToTab("dashboard");
        }}
      >
        <span>{t(m.abrir)}</span>
        <ArrowRight className="size-4" aria-hidden />
      </button>
    </header>
  );
}

function CoreGameCard({
  game,
  ids,
  accounts,
  count,
  previews,
}: {
  game: GameInfo;
  ids: string[];
  accounts: Record<string, AccountSnapshot>;
  count: GameCount;
  previews: Record<string, string> | undefined;
}) {
  const t = useT();
  const desktop = isDesktop();
  const open = (a: AccountSnapshot) => {
    setCurrentGame(game.id);
    goToTab(a.control?.mode === "browser" ? "navegador" : "dashboard", a.id);
  };
  return (
    <section className="card space-y-3 p-3.5 sm:p-4">
      <GameHeader game={game} count={count} summary={count.total ? t(m.abertasDeTotal, { open: count.open, total: count.total }) : t(m.nenhumaConta)} />
      {ids.length > 0 && (
        <ul className="space-y-1.5">
          {ids.map((id) => {
            const a = accounts[id];
            if (!a) return null;
            const browser = a.control?.mode === "browser";
            const notOpened = classifyCoreAccount(a) === "not-opened";
            return (
              <li key={id}>
                <button
                  type="button"
                  onClick={() => open(a)}
                  className="flex w-full items-center gap-3 rounded-well bg-tile px-3 py-2 text-left transition-colors hover:bg-raised"
                >
                  <StatusPill status={a.status} paused={a.paused} state={a.state} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-fg">{a.nick}</span>
                    <span className="block text-[11px] text-mute">
                      {browser ? t(m.navegador) : t(m.direta)}
                      {notOpened && <> · {t(m.naoAberta)}</>}
                    </span>
                  </span>
                  {desktop && browser && !notOpened && <Thumb src={previews?.[id]} className="w-24 shrink-0 sm:w-32" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const BrowserGameCard = memo(function BrowserGameCard({
  game,
  tabs,
  previews,
}: {
  game: GameInfo;
  tabs: OtherTabInfo[];
  previews: Record<string, string> | undefined;
}) {
  const t = useT();
  const count = useMemo(() => countTabs(tabs), [tabs]);
  const focus = () => {
    setCurrentGame(game.id);
    goToTab("dashboard");
  };
  return (
    <section className="card space-y-3 p-3.5 sm:p-4">
      <GameHeader game={game} count={count} summary={tabs.length ? t(m.abertas, { n: count.open }) : t(m.nenhumaConta)} />
      {tabs.length > 0 && (
        <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {tabs.map((tab, i) => {
            const name = tab.name || tab.pageTitle || t(m.conta, { n: i + 1 });
            return (
              <li key={tab.id} className="min-w-0 space-y-1.5">
                <button type="button" onClick={focus} title={name} className="group block w-full space-y-1.5 text-left">
                  <span className="relative block">
                    <Thumb src={previews?.[tab.id]} className="ring-brand/60 transition-shadow group-hover:ring-2" />
                    {(tab.loading || tab.audible) && (
                      <span className="absolute right-1.5 top-1.5 flex items-center gap-1">
                        {tab.loading && (
                          <span title={t(m.carregando)} className="rounded-full bg-void/80 p-1 text-fg">
                            <Loader2 className="size-3 animate-spin" aria-hidden />
                            <span className="sr-only">{t(m.carregando)}</span>
                          </span>
                        )}
                        {tab.audible && (
                          <span title={t(m.tocandoAudio)} className="rounded-full bg-void/80 p-1 text-fg">
                            <Volume2 className="size-3" aria-hidden />
                            <span className="sr-only">{t(m.tocandoAudio)}</span>
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-sm font-semibold text-fg">{name}</span>
                </button>
                {tab.problem && (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-well bg-danger/10 px-2 py-1.5 text-xs font-semibold text-danger">
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">{t(m.problema)}</span>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-fg hover:bg-raised"
                      onClick={() => void window.tavern?.browserGames?.accounts(game.id).reload(tab.id).catch(() => {})}
                    >
                      <RotateCw className="size-3" aria-hidden />
                      {t(m.recarregar)}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
});

const NO_TABS: OtherTabInfo[] = [];

/** Visão geral do app: todos os jogos, contas abertas e o que precisa de ação, com miniaturas (desktop). */
export function OverviewView() {
  const t = useT();
  useHideDeckViews(true);
  const games = useGames();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const tabsByGame = useAllBrowserGameTabs();
  const previews = useOverviewPreviews(true);

  const coreCount = useMemo(() => countCore(ids.map((id) => accounts[id]).filter((a): a is AccountSnapshot => Boolean(a))), [ids, accounts]);
  const counts = useMemo(
    () => games.map((g) => (g.kind === "browser" ? countTabs(tabsByGame[g.id] ?? NO_TABS) : coreCount)),
    [games, tabsByGame, coreCount],
  );
  const totals = overviewTotals(counts);

  return (
    <div className="space-y-3 sm:space-y-4">
      <section className="card flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 sm:px-4">
        <p className="tnum text-sm text-mute">
          <span className="font-semibold text-fg">{t(m.jogosAtivos, { n: totals.activeGames })}</span>
          {" · "}
          <span className="font-semibold text-fg">{t(m.contasAbertas, { n: totals.openAccounts })}</span>
          {" · "}
          <span className={totals.actionAccounts > 0 ? "font-semibold text-danger" : ""}>{t(m.precisamAcao, { n: totals.actionAccounts })}</span>
        </p>
        <Usage label={t(m.app)} />
      </section>
      {games.map((game, i) =>
        game.kind === "browser" ? (
          <BrowserGameCard key={game.id} game={game} tabs={tabsByGame[game.id] ?? NO_TABS} previews={previews?.games[game.id]} />
        ) : (
          <CoreGameCard key={game.id} game={game} ids={ids} accounts={accounts} count={counts[i]} previews={previews?.pokeidle} />
        ),
      )}
    </div>
  );
}
