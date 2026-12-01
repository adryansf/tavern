import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronsUpDown, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AddGameDialog } from "@/components/BrowserGameView";
import { tintOf } from "@/components/FormDialog";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { GAME_UI, setCurrentGame, siteHost, useCurrentGame, useGames, type GameInfo } from "@/lib/games";
import { msgs, useT } from "@/lib/i18n";
import { countCore, countTabs, type GameCount } from "@/lib/overview";
import { useAllBrowserGameTabs } from "@/lib/overviewData";
import { useAccountIds, useAccountsMap } from "@/lib/telemetry";
import type { AccountSnapshot } from "@/lib/types";
import { useEscape } from "@/lib/escape";

const m = msgs({
  jogos: { pt: "Jogos", en: "Games", es: "Juegos" },
  adicionar: { pt: "Adicionar jogo pelo endereço", en: "Add game by address", es: "Añadir juego por dirección" },
  novos: { pt: "Novos jogos chegam com as atualizações do app.", en: "New games arrive with app updates.", es: "Los juegos nuevos llegan con las actualizaciones de la app." },
  jogoTitle: { pt: "Jogo: {nome}", en: "Game: {nome}", es: "Juego: {nome}" },
  jogo: { pt: "Jogo", en: "Game", es: "Juego" },
  precisaAcao: { pt: "precisa de ação", en: "needs action", es: "necesita acción" },
});

const NO_TABS: never[] = [];

/** Selo à direita do nome: PokéIdle mostra abertas/total; jogos adicionados, só as abertas. */
function CountBadge({ count, showTotal }: { count: GameCount; showTotal: boolean }) {
  const t = useT();
  if (count.total === 0) return null;
  return (
    <span className="tnum flex shrink-0 items-center gap-1.5 text-xs font-semibold text-mute">
      {count.action > 0 && (
        <>
          <span aria-hidden className="size-2 rounded-full bg-danger" />
          <span className="sr-only">{t(m.precisaAcao)}</span>
        </>
      )}
      {showTotal ? `${count.open}/${count.total}` : count.open}
    </span>
  );
}

/** Logo ou sigla do jogo no seletor. */
export function GameMark({ game, className = "size-8 text-sm" }: { game: GameInfo; className?: string }) {
  const ui = GAME_UI[game.id];
  if (game.kind === "browser") {
    // Jogo adicionado pelo endereço: o favicon do site, ou a inicial numa cor própria.
    return game.icon ? (
      <span aria-hidden className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#f3efe8] ${className}`}>
        <img src={game.icon} alt="" className="size-[72%] object-contain" />
      </span>
    ) : (
      <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-lg font-display font-extrabold text-void ${className}`} style={{ background: tintOf(game.id) }}>
        {game.name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  if (ui?.logo) {
    return <img src={ui.logo} alt="" aria-hidden className={`shrink-0 rounded-lg object-contain ${className}`} />;
  }
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-lg font-display font-extrabold text-void ${className}`}
      style={{ background: ui?.tint ?? "rgb(var(--mute))" }}
    >
      {ui?.mark ?? game.name.slice(0, 1)}
    </span>
  );
}

// O diálogo "Adicionar jogo" é aberto pela lista, mas a lista fecha junto com o menu: ele vive fora dela.
let addingOpen = false;
const addingSubs = new Set<() => void>();
function setAdding(v: boolean) {
  addingOpen = v;
  addingSubs.forEach((f) => f());
}
/** Monte uma vez (no App): mostra o diálogo "Adicionar jogo" quando a lista pedir. */
export function AddGameHost() {
  const open = useSyncExternalStore(
    (f) => {
      addingSubs.add(f);
      return () => addingSubs.delete(f);
    },
    () => addingOpen,
  );
  return <AnimatePresence>{open && <AddGameDialog onClose={() => setAdding(false)} />}</AnimatePresence>;
}

/** Lista de jogos (usada no menu lateral e na folha "Mais" do celular). */
export function GameList({ onPick }: { onPick?: () => void }) {
  const t = useT();
  const games = useGames();
  const cur = useCurrentGame();
  const ids = useAccountIds();
  const accounts = useAccountsMap();
  const tabsByGame = useAllBrowserGameTabs();
  const coreCount = useMemo(
    () => countCore(ids.map((id) => accounts[id]).filter((a): a is AccountSnapshot => Boolean(a))),
    [ids, accounts],
  );
  const listRef = useRef<HTMLUListElement>(null);

  const onOptionKeyDown = (e: React.KeyboardEvent<HTMLLIElement>, gameId: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setCurrentGame(gameId);
      onPick?.();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const opts = [...(listRef.current?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])];
    const i = opts.indexOf(e.currentTarget);
    if (i >= 0 && opts.length > 0) {
      opts[(i + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length]?.focus();
    }
  };

  return (
    <div>
      <ul ref={listRef} role="listbox" aria-label={t(m.jogos)} className="flex flex-col gap-0.5">
        {games.map((g) => {
          const on = g.id === cur.id;
          return (
            <li
              key={g.id}
              role="option"
              aria-selected={on}
              tabIndex={0}
              onClick={() => {
                setCurrentGame(g.id);
                onPick?.();
              }}
              onKeyDown={(e) => onOptionKeyDown(e, g.id)}
              className={`flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${on ? "bg-raised" : "hover:bg-tile"}`}
            >
              <GameMark game={g} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-fg">{g.name}</span>
                {g.site && <span className="block truncate text-xs text-mute">{siteHost(g.site)}</span>}
              </span>
              <CountBadge count={g.kind === "browser" ? countTabs(tabsByGame[g.id] ?? NO_TABS) : coreCount} showTotal={g.kind !== "browser"} />
              {on && <Check className="size-4 shrink-0 text-brand" aria-hidden />}
            </li>
          );
        })}
      </ul>
      {window.tavern?.browserGames ? (
        <div className="mt-1.5 border-t border-line pt-1.5">
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              onPick?.();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-semibold text-brand transition-colors hover:bg-tile"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-dashed border-brand/50">
              <Plus className="size-4" aria-hidden />
            </span>
            {t(m.adicionar)}
          </button>
        </div>
      ) : (
        <p className="mt-2 border-t border-line px-2.5 pt-2 text-xs leading-relaxed text-mute">{t(m.novos)}</p>
      )}
    </div>
  );
}

/** Seletor de jogo no topo do menu lateral. No trilho estreito (640–1024px) mostra só a sigla. */
export function GameSwitcher({ onPick }: { onPick?: () => void } = {}) {
  const t = useT();
  const cur = useCurrentGame();
  const [open, setOpen] = useState(false);
  useEscape(() => setOpen(false), open);
  useHideDeckViews(open);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative px-2 lg:px-3 rail:px-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={t(m.jogoTitle, { nome: cur.name })}
        className="flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-2 py-2 text-left transition-colors hover:border-line-strong rail:justify-center rail:border-transparent rail:bg-transparent rail:px-0"
      >
        <GameMark game={cur} />
        <span className="min-w-0 flex-1 rail:hidden">
          <span className="block text-xs text-mute">{t(m.jogo)}</span>
          <span className="block truncate text-sm font-semibold text-fg">{cur.name}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-mute rail:hidden" aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="dialog absolute left-2 top-full z-50 mt-1.5 w-64 p-1.5 lg:left-3 lg:right-3 lg:w-auto rail:right-auto rail:w-64"
          >
            <GameList
              onPick={() => {
                setOpen(false);
                onPick?.();
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
