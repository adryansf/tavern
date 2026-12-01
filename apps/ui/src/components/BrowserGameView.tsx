import { AnimatePresence } from "framer-motion";
import {
  Activity, Columns2, ExternalLink, LayoutGrid, Loader2, Maximize2, MonitorPlay, MoreHorizontal, PictureInPicture2, Plus, RotateCw, Rows2, Settings2,
  Volume2, VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameMark } from "@/components/GameSwitcher";
import { Field, FormDialog, hostOf, ipcError, tintOf } from "@/components/FormDialog";
import { ResourceMonitor } from "@/components/ResourceMonitor";
import { ConfirmDialog } from "@/components/ui";
import { useDeckOverlayHidden } from "@/lib/deckOverlay";
import { readPref, usePref, writePref } from "@/lib/prefs";
import { setCurrentGame, type GameInfo } from "@/lib/games";
import type { NativeMenuItem, OtherTabInfo, TabGroupBridge, TabRect } from "@/lib/transport";
import { msgs, useT, type StrMsg, type Translate } from "@/lib/i18n";

/**
 * Jogo adicionado pelo endereço (ex.: https://lolidle.com/jogar): até 4 contas lado a lado, no mesmo painel do
 * Navegador do PokéIdle (Grade 2×2, Colunas, Linhas, Foco). Cada conta é uma página com sessão própria; o app não
 * automatiza nada aqui. As páginas são `WebContentsView` nativas posicionadas por cima das áreas marcadas
 * (veja tabs-host.ts e browser-games.ts no app desktop).
 */

const MAX_ACCOUNTS = 4;
type Layout = "grid" | "cols" | "rows" | "focus";
const LAYOUT_IDS: readonly Layout[] = ["grid", "cols", "rows", "focus"];
const LAYOUTS: { id: Layout; label: StrMsg; Icon: typeof LayoutGrid }[] = [
  { id: "grid", label: { pt: "Grade", en: "Grid", es: "Cuadrícula" }, Icon: LayoutGrid },
  { id: "cols", label: { pt: "Colunas", en: "Columns", es: "Columnas" }, Icon: Columns2 },
  { id: "rows", label: { pt: "Linhas", en: "Rows", es: "Filas" }, Icon: Rows2 },
  { id: "focus", label: { pt: "Foco", en: "Focus", es: "Foco" }, Icon: Maximize2 },
];
const m = msgs({
  conta: { pt: "Conta {n}", en: "Account {n}", es: "Cuenta {n}" },
  adicionarJogo: { pt: "Adicionar jogo", en: "Add game", es: "Añadir juego" },
  adicionando: { pt: "Adicionando…", en: "Adding…", es: "Añadiendo…" },
  adicionar: { pt: "Adicionar", en: "Add", es: "Añadir" },
  enderecoJogo: { pt: "Endereço do jogo", en: "Game address", es: "Dirección del juego" },
  nomeOpcional: { pt: "Nome (opcional)", en: "Name (optional)", es: "Nombre (opcional)" },
  exNome: { pt: "Ex.: LoL Idle", en: "E.g. LoL Idle", es: "Ej.: LoL Idle" },
  addJogoNota: {
    pt: "O jogo entra no seletor de jogos com um painel de até {n} contas lado a lado, cada uma com o próprio login. O app não automatiza nada nesses jogos.",
    en: "The game is added to the game switcher with a dashboard of up to {n} accounts side by side, each with its own login. The app doesn't automate anything in these games.",
    es: "El juego se agrega al selector de juegos con un panel de hasta {n} cuentas lado a lado, cada una con su propio inicio de sesión. La app no automatiza nada en estos juegos.",
  },
  editarJogo: { pt: "Editar jogo", en: "Edit game", es: "Editar juego" },
  salvando: { pt: "Salvando…", en: "Saving…", es: "Guardando…" },
  salvar: { pt: "Salvar", en: "Save", es: "Guardar" },
  nome: { pt: "Nome", en: "Name", es: "Nombre" },
  nomeJogo: { pt: "Nome do jogo", en: "Game name", es: "Nombre del juego" },
  editNota: {
    pt: "Se o endereço mudar, as contas passam a abrir no novo (o login de cada uma continua salvo).",
    en: "If the address changes, the accounts will open at the new one (each one's login stays saved).",
    es: "Si cambia la dirección, las cuentas pasan a abrirse en la nueva (el inicio de sesión de cada una sigue guardado).",
  },
  removerEste: { pt: "Remover este jogo…", en: "Remove this game…", es: "Eliminar este juego…" },
  adicionarConta: { pt: "Adicionar conta", en: "Add account", es: "Añadir cuenta" },
  abrindo: { pt: "Abrindo…", en: "Opening…", es: "Abriendo…" },
  nomeConta: { pt: "Nome da conta (opcional)", en: "Account name (optional)", es: "Nombre de la cuenta (opcional)" },
  addContaNota: {
    pt: "A conta abre numa sessão só dela: faça o login do jogo no painel. Cada conta guarda o próprio login, então dá para ter até {n} contas diferentes ao mesmo tempo.",
    en: "The account opens in its own session: sign in to the game in the dashboard. Each account keeps its own login, so you can have up to {n} different accounts at once.",
    es: "La cuenta se abre en una sesión propia: inicia sesión en el juego desde el panel. Cada cuenta guarda su propio inicio de sesión, así que puedes tener hasta {n} cuentas distintas a la vez.",
  },
  renomearConta: { pt: "Renomear conta", en: "Rename account", es: "Renombrar cuenta" },
  layoutPainel: { pt: "Layout do painel", en: "Dashboard layout", es: "Diseño del panel" },
  zoomContas: { pt: "Zoom das contas", en: "Account zoom", es: "Zoom de las cuentas" },
  diminuirZoom: { pt: "Diminuir zoom", en: "Zoom out", es: "Reducir zoom" },
  aumentarZoom: { pt: "Aumentar zoom", en: "Zoom in", es: "Aumentar zoom" },
  zoomFoco: { pt: "No modo Foco o zoom é sempre 100%", en: "In Focus mode, zoom is always 100%", es: "En el modo Foco el zoom siempre es 100%" },
  zoomPadrao: { pt: "Voltar ao padrão ({p}%)", en: "Reset to default ({p}%)", es: "Volver al predeterminado ({p}%)" },
  somTodas: { pt: "Ativar o som de todas as contas", en: "Unmute all accounts", es: "Activar el sonido de todas las cuentas" },
  silenciarTodas: { pt: "Silenciar todas as contas", en: "Mute all accounts", es: "Silenciar todas las cuentas" },
  semSom: { pt: "Sem som", en: "Muted", es: "Sin sonido" },
  comSom: { pt: "Com som", en: "Sound on", es: "Con sonido" },
  limite: { pt: "Limite de {n} contas", en: "Limit of {n} accounts", es: "Límite de {n} cuentas" },
  contaBtn: { pt: "Conta", en: "Account", es: "Cuenta" },
  recursos: { pt: "Consumo de recursos", en: "Resource usage", es: "Consumo de recursos" },
  editarJogoTitle: { pt: "Editar jogo (nome e endereço)", en: "Edit game (name and address)", es: "Editar juego (nombre y dirección)" },
  menuRenomear: { pt: "Renomear…", en: "Rename…", es: "Renombrar…" },
  menuHome: { pt: "Voltar à página inicial", en: "Back to home page", es: "Volver a la página de inicio" },
  menuFoco: { pt: "Ver em Foco", en: "View in Focus", es: "Ver en Foco" },
  menuEsquerda: { pt: "Mover para a esquerda", en: "Move left", es: "Mover a la izquierda" },
  menuDireita: { pt: "Mover para a direita", en: "Move right", es: "Mover a la derecha" },
  menuSair: { pt: "Sair da conta (apagar login)…", en: "Sign out (clear login)…", es: "Cerrar sesión (borrar inicio de sesión)…" },
  menuRemover: { pt: "Remover conta…", en: "Remove account…", es: "Eliminar cuenta…" },
  soDesktop: {
    pt: "Os jogos adicionados pelo endereço só funcionam no aplicativo para computador.",
    en: "Games added by address only work in the desktop app.",
    es: "Los juegos añadidos por dirección solo funcionan en la aplicación de escritorio.",
  },
  removerJogoTitulo: { pt: "Remover {nome}?", en: "Remove {nome}?", es: "¿Eliminar {nome}?" },
  removendo: { pt: "Removendo…", en: "Removing…", es: "Eliminando…" },
  removerJogo: { pt: "Remover jogo", en: "Remove game", es: "Eliminar juego" },
  removerJogoMsg: {
    pt: (v: { n: number }) => <>O jogo sai do seletor e {v.n === 1 ? "a conta dele é fechada" : `as ${v.n} contas dele são fechadas`}, com os logins apagados deste computador. As contas no jogo não mudam.</>,
    en: (v: { n: number }) => <>The game leaves the switcher and {v.n === 1 ? "its account is closed" : `its ${v.n} accounts are closed`}, with the logins cleared from this computer. The in-game accounts don't change.</>,
    es: (v: { n: number }) => <>El juego sale del selector y {v.n === 1 ? "su cuenta se cierra" : `sus ${v.n} cuentas se cierran`}, con los inicios de sesión borrados de este equipo. Las cuentas en el juego no cambian.</>,
  },
  removerContaTitulo: { pt: "Remover esta conta?", en: "Remove this account?", es: "¿Eliminar esta cuenta?" },
  remover: { pt: "Remover", en: "Remove", es: "Eliminar" },
  removerContaMsg: {
    pt: (v: { nome: string }) => <>A conta <b className="text-fg">{v.nome}</b> sai do painel e o login dela neste computador é apagado. A conta no jogo não muda.</>,
    en: (v: { nome: string }) => <>The account <b className="text-fg">{v.nome}</b> leaves the dashboard and its login on this computer is cleared. The in-game account doesn't change.</>,
    es: (v: { nome: string }) => <>La cuenta <b className="text-fg">{v.nome}</b> sale del panel y su inicio de sesión en este equipo se borra. La cuenta en el juego no cambia.</>,
  },
  sairTitulo: { pt: "Sair da conta?", en: "Sign out?", es: "¿Cerrar sesión?" },
  apagarLogin: { pt: "Apagar login", en: "Clear login", es: "Borrar inicio de sesión" },
  sairMsg: {
    pt: <>Apaga o login e os dados salvos do jogo <b className="text-fg">só nesta conta</b> e volta para a página inicial, para entrar com outra conta.</>,
    en: <>Clears the login and saved game data <b className="text-fg">for this account only</b> and goes back to the home page, so you can sign in with another account.</>,
    es: <>Borra el inicio de sesión y los datos guardados del juego <b className="text-fg">solo en esta cuenta</b> y vuelve a la página de inicio, para entrar con otra cuenta.</>,
  },
  nenhumaConta: { pt: "Nenhuma conta de {nome} ainda", en: "No {nome} accounts yet", es: "Todavía no hay cuentas de {nome}" },
  adicioneAte: {
    pt: "Adicione até {n} contas. Cada uma tem a sua própria sessão (o próprio login) e aparece aqui lado a lado.",
    en: "Add up to {n} accounts. Each one has its own session (its own login) and shows up here side by side.",
    es: "Añade hasta {n} cuentas. Cada una tiene su propia sesión (su propio inicio de sesión) y aparece aquí lado a lado.",
  },
  carregando: { pt: "Carregando", en: "Loading", es: "Cargando" },
  ativarSom: { pt: "Ativar som", en: "Unmute", es: "Activar sonido" },
  silenciar: { pt: "Silenciar", en: "Mute", es: "Silenciar" },
  recarregar: { pt: "Recarregar", en: "Reload", es: "Recargar" },
  trazerPainel: { pt: "Trazer de volta ao painel", en: "Bring back to the dashboard", es: "Traer de vuelta al panel" },
  janelaPropria: { pt: "Abrir em janela própria", en: "Open in its own window", es: "Abrir en ventana propia" },
  maisOpcoes: { pt: "Mais opções da conta", en: "More account options", es: "Más opciones de la cuenta" },
  janelaAberta: { pt: "Esta conta está aberta numa janela própria.", en: "This account is open in its own window.", es: "Esta cuenta está abierta en una ventana propia." },
  trazer: { pt: "Trazer de volta", en: "Bring back", es: "Traer de vuelta" },
});
const DEFAULT_ZOOM = 0.8;
const clampZoom = (z: number) => Math.max(0.5, Math.min(1.5, Math.round(z * 100) / 100));
const nameOf = (t: OtherTabInfo, i: number, tt: Translate) => t.name || tt(m.conta, { n: i + 1 });

function useAccounts(bridge: TabGroupBridge | undefined) {
  const [accounts, setAccounts] = useState<OtherTabInfo[] | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let alive = true;
    void bridge.list().then((t) => alive && setAccounts(t)).catch(() => alive && setAccounts([]));
    const off = bridge.onChange((t) => setAccounts(t));
    return () => {
      alive = false;
      off();
    };
  }, [bridge]);
  return accounts;
}

/** Nome sugerido pelo endereço, igual ao do app desktop: "https://lolidle.com/jogar" → "Lolidle". */
const SECOND_LEVEL = new Set(["com", "net", "org", "co", "gov", "edu", "ac", "gg"]);
export function nameFromUrl(raw: string): string {
  try {
    const url = /^[a-z][a-z0-9+.-]*:/i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
    const labels = new URL(url).hostname.replace(/^www\./, "").split(".");
    if (labels.length > 1) labels.pop();
    while (labels.length > 1 && SECOND_LEVEL.has(labels.at(-1)!)) labels.pop();
    const word = labels.at(-1) ?? "";
    return word ? word.charAt(0).toUpperCase() + word.slice(1) : "";
  } catch {
    return "";
  }
}

/** Adicionar um jogo pelo endereço. Ao terminar, o jogo novo vira o jogo aberto. */
export function AddGameDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const bridge = window.tavern!.browserGames!;
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const suggested = nameFromUrl(url);
  return (
    <FormDialog
      title={t(m.adicionarJogo)}
      submitLabel={busy ? t(m.adicionando) : t(m.adicionar)}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        setBusy(true);
        setError(null);
        bridge
          .add(url, name)
          .then((g) => {
            setCurrentGame(g.id);
            onClose();
          })
          .catch((e) => {
            setError(ipcError(e));
            setBusy(false);
          });
      }}
    >
      <Field label={t(m.enderecoJogo)} placeholder="https://lolidle.com/jogar" value={url} onChange={(e) => setUrl(e.target.value)} autoFocus required spellCheck={false} />
      <Field label={t(m.nomeOpcional)} placeholder={suggested || t(m.exNome)} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
      <p className="text-xs leading-relaxed text-mute">
        {t(m.addJogoNota, { n: MAX_ACCOUNTS })}
      </p>
    </FormDialog>
  );
}

/** Editar nome/endereço do jogo, ou removê-lo. */
function EditGameDialog({ game, onClose, onRemove }: { game: GameInfo; onClose: () => void; onRemove: () => void }) {
  const t = useT();
  const bridge = window.tavern!.browserGames!;
  const [url, setUrl] = useState(game.site ?? "");
  const [name, setName] = useState(game.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title={t(m.editarJogo)}
      submitLabel={busy ? t(m.salvando) : t(m.salvar)}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        setBusy(true);
        setError(null);
        bridge
          .update(game.id, { name, url })
          .then(onClose)
          .catch((e) => {
            setError(ipcError(e));
            setBusy(false);
          });
      }}
    >
      <Field label={t(m.nome)} placeholder={nameFromUrl(url) || t(m.nomeJogo)} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus />
      <Field label={t(m.enderecoJogo)} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} required spellCheck={false} />
      <p className="text-xs leading-relaxed text-mute">
        {t(m.editNota)}
      </p>
      <div className="border-t border-line pt-3">
        <button type="button" className="text-sm font-semibold text-danger hover:underline" onClick={onRemove} disabled={busy}>
          {t(m.removerEste)}
        </button>
      </div>
    </FormDialog>
  );
}

function AddDialog({ bridge, count, muted, zoom, onClose, onAdded }: { bridge: TabGroupBridge; count: number; muted: boolean; zoom: number; onClose: () => void; onAdded: (id: string) => void }) {
  const t = useT();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <FormDialog
      title={t(m.adicionarConta)}
      submitLabel={busy ? t(m.abrindo) : t(m.adicionar)}
      busy={busy}
      error={error}
      onClose={onClose}
      onSubmit={() => {
        setBusy(true);
        setError(null);
        bridge
          .create(null, name || t(m.conta, { n: count + 1 }), { muted, zoom })
          .then((t) => onAdded(t.id))
          .catch((e) => {
            setError(ipcError(e));
            setBusy(false);
          });
      }}
    >
      <Field label={t(m.nomeConta)} placeholder={t(m.conta, { n: count + 1 })} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus />
      <p className="text-xs leading-relaxed text-mute">
        {t(m.addContaNota, { n: MAX_ACCOUNTS })}
      </p>
    </FormDialog>
  );
}

function RenameDialog({ bridge, account, fallback, onClose }: { bridge: TabGroupBridge; account: OtherTabInfo; fallback: string; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(account.name);
  return (
    <FormDialog title={t(m.renomearConta)} submitLabel={t(m.salvar)} onClose={onClose} onSubmit={() => void bridge.rename(account.id, name).finally(onClose)}>
      <Field label={t(m.nome)} placeholder={fallback} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} autoFocus />
    </FormDialog>
  );
}

function IconBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex size-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-tile hover:text-fg ${active ? "text-brand" : "text-mute"}`}
    >
      {children}
    </button>
  );
}

/** Toolbar do painel: layout, zoom, som de todas, adicionar conta, recursos e endereço. */
function Toolbar({
  layout, setLayout, zoom, setZoom, allMuted, toggleAllMuted, count, onAdd, onResources, onEdit,
}: {
  layout: Layout;
  setLayout: (l: Layout) => void;
  zoom: number;
  setZoom: (z: number) => void;
  allMuted: boolean;
  toggleAllMuted: () => void;
  count: number;
  onAdd: () => void;
  onResources: () => void;
  onEdit: () => void;
}) {
  const t = useT();
  const inFocus = layout === "focus";
  const pct = Math.round((inFocus ? 1 : zoom) * 100);
  const seg = "inline-flex h-8 items-center justify-center rounded-md text-xs font-medium transition-colors";
  return (
    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
      <div className="flex items-center rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t(m.layoutPainel)}>
        {LAYOUTS.map(({ id, label, Icon }) => {
          const on = layout === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setLayout(id)}
              aria-pressed={on}
              title={t(label)}
              className={`${seg} gap-1.5 px-2 ${on ? "bg-brand font-semibold text-void" : "text-mute hover:bg-tile hover:text-fg"}`}
            >
              <Icon className="size-3.5" aria-hidden />
              <span className="hidden lg:inline">{t(label)}</span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center rounded-lg border border-line bg-surface p-0.5" role="group" aria-label={t(m.zoomContas)}>
        <button type="button" className={`${seg} size-8 text-sm font-bold text-mute hover:bg-tile hover:text-fg disabled:opacity-40`} disabled={inFocus || zoom <= 0.5} onClick={() => setZoom(zoom - 0.1)} aria-label={t(m.diminuirZoom)} title={t(m.diminuirZoom)}>
          −
        </button>
        <button
          type="button"
          className={`${seg} tnum min-w-12 px-1.5 text-fg hover:bg-tile disabled:opacity-60`}
          disabled={inFocus}
          onClick={() => setZoom(DEFAULT_ZOOM)}
          title={inFocus ? t(m.zoomFoco) : t(m.zoomPadrao, { p: Math.round(DEFAULT_ZOOM * 100) })}
        >
          {pct}%
        </button>
        <button type="button" className={`${seg} size-8 text-sm font-bold text-mute hover:bg-tile hover:text-fg disabled:opacity-40`} disabled={inFocus || zoom >= 1.5} onClick={() => setZoom(zoom + 0.1)} aria-label={t(m.aumentarZoom)} title={t(m.aumentarZoom)}>
          +
        </button>
      </div>
      <button type="button" className="btn" onClick={toggleAllMuted} title={allMuted ? t(m.somTodas) : t(m.silenciarTodas)}>
        {allMuted ? <VolumeX className="size-4" aria-hidden /> : <Volume2 className="size-4" aria-hidden />}
        <span className="hidden xl:inline">{allMuted ? t(m.semSom) : t(m.comSom)}</span>
      </button>
      <button type="button" className="btn" data-active="true" onClick={onAdd} disabled={count >= MAX_ACCOUNTS} title={count >= MAX_ACCOUNTS ? t(m.limite, { n: MAX_ACCOUNTS }) : t(m.adicionarConta)}>
        <Plus className="size-4" aria-hidden />
        <span className="hidden md:inline">{t(m.contaBtn)}</span>
        <span className="tnum text-xs opacity-80">
          {count}/{MAX_ACCOUNTS}
        </span>
      </button>
      <button type="button" className="btn !px-2.5" onClick={onResources} title={t(m.recursos)} aria-label={t(m.recursos)}>
        <Activity className="size-4" aria-hidden />
      </button>
      <button type="button" className="btn !px-2.5" onClick={onEdit} title={t(m.editarJogoTitle)} aria-label={t(m.editarJogo)}>
        <Settings2 className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** Painel de um jogo adicionado pelo endereço. Monte com `key={game.id}`: as preferências são por jogo. */
export function BrowserGameView({ game }: { game: GameInfo }) {
  const t = useT();
  const bridge = useMemo(() => window.tavern?.browserGames?.accounts(game.id), [game.id]);
  const accounts = useAccounts(bridge);
  const overlayHidden = useDeckOverlayHidden();
  const prefKey = (k: string) => `jogo.${game.id}.${k}`;
  const [layout, setLayoutState] = usePref<Layout>(prefKey("layout"), LAYOUT_IDS, "grid");
  const [focusId, setFocusIdState] = useState<string | null>(() => readPref(prefKey("foco")));
  const [zoom, setZoomState] = useState<number>(() => {
    const n = Number(readPref(prefKey("zoom")));
    return Number.isFinite(n) && n > 0 ? clampZoom(n) : DEFAULT_ZOOM;
  });
  const [dialog, setDialog] = useState<null | "edit" | "add" | "resources" | "remove-game">(null);
  const [renaming, setRenaming] = useState<OtherTabInfo | null>(null);
  const [removing, setRemoving] = useState<OtherTabInfo | null>(null);
  const [logout, setLogout] = useState<OtherTabInfo | null>(null);
  const [busy, setBusy] = useState(false);

  const list = accounts ?? [];
  const allMuted = list.length > 0 && list.every((a) => a.muted);
  const focus = list.find((a) => a.id === focusId) ?? list[0] ?? null;
  const visible = layout === "focus" ? (focus ? [focus] : []) : list;
  const effectiveZoom = layout === "focus" ? 1 : zoom;

  const setLayout = (l: Layout) => setLayoutState(l);
  const setFocusId = (id: string) => {
    setFocusIdState(id);
    writePref(prefKey("foco"), id);
  };
  const setZoom = (z: number) => {
    const v = clampZoom(z);
    setZoomState(v);
    writePref(prefKey("zoom"), String(v));
  };

  // O zoom vale para todas as contas (no Foco, sempre 100%).
  const zoomKey = `${effectiveZoom}:${list.length}`;
  useEffect(() => {
    if (bridge && list.length) void bridge.setAllZoom(effectiveZoom);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridge, zoomKey]);

  // ------------------------------------------------ posição das páginas nativas
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const rafRef = useRef(0);
  const roRef = useRef<ResizeObserver | null>(null);
  const stateRef = useRef({ visible, hidden: overlayHidden });
  stateRef.current = { visible, hidden: overlayHidden };

  const syncNow = useCallback(() => {
    if (!bridge) return;
    const { visible: vis, hidden } = stateRef.current;
    if (hidden || document.hidden) return bridge.sync([]);
    const rects: TabRect[] = [];
    for (const a of vis) {
      if (a.detached) continue;
      const el = slotRefs.current[a.id];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 20 && r.height >= 20) rects.push({ id: a.id, x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) });
    }
    bridge.sync(rects);
  }, [bridge]);
  const scheduleSync = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(syncNow);
  }, [syncNow]);

  const setSlotRef = useCallback(
    (id: string) => (el: HTMLDivElement | null) => {
      const prev = slotRefs.current[id];
      if (prev === el) return;
      if (prev) roRef.current?.unobserve(prev);
      slotRefs.current[id] = el;
      if (el) roRef.current?.observe(el);
      scheduleSync();
    },
    [scheduleSync],
  );

  useEffect(() => {
    if (!bridge) return;
    const ro = new ResizeObserver(scheduleSync);
    roRef.current = ro;
    for (const el of Object.values(slotRefs.current)) if (el) ro.observe(el);
    window.addEventListener("resize", scheduleSync);
    window.addEventListener("scroll", scheduleSync, true);
    document.addEventListener("visibilitychange", scheduleSync);
    return () => {
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      roRef.current = null;
      window.removeEventListener("resize", scheduleSync);
      window.removeEventListener("scroll", scheduleSync, true);
      document.removeEventListener("visibilitychange", scheduleSync);
      bridge.sync([]); // saiu da tela: esconde todas (elas continuam rodando)
    };
  }, [bridge, scheduleSync]);

  const visSig = visible.map((a) => `${a.id}:${a.detached ? 1 : 0}`).join("|");
  useEffect(() => {
    scheduleSync();
  }, [visSig, overlayHidden, layout, scheduleSync]);

  // ------------------------------------------------ ações
  const openMenu = async (a: OtherTabInfo, i: number, at?: { x: number; y: number }) => {
    if (!bridge) return;
    const items: NativeMenuItem[] = [
      { id: "rename", label: t(m.menuRenomear) },
      { id: "home", label: t(m.menuHome) },
      { id: "focus", label: t(m.menuFoco) },
      { type: "separator" },
      { id: "left", label: t(m.menuEsquerda), enabled: i > 0 },
      { id: "right", label: t(m.menuDireita), enabled: i < list.length - 1 },
      { type: "separator" },
      { id: "logout", label: t(m.menuSair) },
      { id: "remove", label: t(m.menuRemover) },
    ];
    const pick = window.tavern?.menu ? await window.tavern.menu(items, at) : null;
    switch (pick) {
      case "rename": return setRenaming(a);
      case "home": return void bridge.home(a.id);
      case "focus":
        setFocusId(a.id);
        return setLayout("focus");
      case "left": return void bridge.move(a.id, i - 1);
      case "right": return void bridge.move(a.id, i + 1);
      case "logout": return setLogout(a);
      case "remove": return setRemoving(a);
    }
  };

  const gridClass = useMemo(() => {
    const n = visible.length;
    if (layout === "focus" || n <= 1) return "grid-cols-1 grid-rows-1";
    if (layout === "rows") return "grid-cols-1 auto-rows-fr";
    if (layout === "cols") return n === 2 ? "grid-cols-2" : n === 3 ? "grid-cols-3" : "grid-cols-2 xl:grid-cols-4 auto-rows-fr";
    return n === 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2";
  }, [layout, visible.length]);

  if (!bridge) {
    return (
      <div className="card mx-auto mt-10 max-w-md p-6 text-center">
        <MonitorPlay className="mx-auto size-8 text-mute" aria-hidden />
        <p className="mt-3 text-sm text-mute">{t(m.soDesktop)}</p>
      </div>
    );
  }

  const dialogs = (
    <>
      <AnimatePresence>{dialog === "edit" && <EditGameDialog game={game} onClose={() => setDialog(null)} onRemove={() => setDialog("remove-game")} />}</AnimatePresence>
      <ConfirmDialog
        open={dialog === "remove-game"}
        title={t(m.removerJogoTitulo, { nome: game.name })}
        busy={busy}
        busyLabel={t(m.removendo)}
        confirmLabel={t(m.removerJogo)}
        onCancel={() => !busy && setDialog(null)}
        onConfirm={() => {
          setBusy(true);
          void window.tavern!.browserGames!.remove(game.id).finally(() => {
            setBusy(false);
            setDialog(null);
          });
        }}
        message={t(m.removerJogoMsg, { n: list.length })}
      />
      <AnimatePresence>
        {dialog === "add" && (
          <AddDialog
            bridge={bridge}
            count={list.length}
            muted={allMuted}
            zoom={effectiveZoom}
            onClose={() => setDialog(null)}
            onAdded={(id) => {
              setDialog(null);
              if (layout === "focus") setFocusId(id);
            }}
          />
        )}
      </AnimatePresence>
      <AnimatePresence>{dialog === "resources" && <ResourceMonitor gameId={game.id} onClose={() => setDialog(null)} />}</AnimatePresence>
      <AnimatePresence>
        {renaming && <RenameDialog bridge={bridge} account={renaming} fallback={nameOf(renaming, list.indexOf(renaming), t)} onClose={() => setRenaming(null)} />}
      </AnimatePresence>
      <ConfirmDialog
        open={removing !== null}
        title={t(m.removerContaTitulo)}
        busy={busy}
        busyLabel={t(m.removendo)}
        confirmLabel={t(m.remover)}
        onCancel={() => !busy && setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          setBusy(true);
          void bridge.remove(removing.id).finally(() => {
            setBusy(false);
            setRemoving(null);
          });
        }}
        message={t(m.removerContaMsg, { nome: removing ? nameOf(removing, list.indexOf(removing), t) : "" })}
      />
      <ConfirmDialog
        open={logout !== null}
        title={t(m.sairTitulo)}
        confirmLabel={t(m.apagarLogin)}
        onCancel={() => setLogout(null)}
        onConfirm={() => {
          if (logout) void bridge.clearData(logout.id);
          setLogout(null);
        }}
        message={t(m.sairMsg)}
      />
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Foco: escolhe qual conta aparece. */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5" role={layout === "focus" ? "tablist" : undefined}>
          {layout === "focus" &&
            list.map((a, i) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={a.id === focus?.id}
                onClick={() => setFocusId(a.id)}
                className={`flex h-8 items-center gap-2 rounded-lg border px-2.5 text-sm transition-colors ${a.id === focus?.id ? "border-line-strong bg-raised text-fg" : "border-transparent bg-tile/60 text-mute hover:text-fg"}`}
              >
                <span className="size-2 rounded-full" style={{ background: tintOf(a.id) }} aria-hidden />
                {nameOf(a, i, t)}
              </button>
            ))}
          {game.site && <span className="hidden truncate text-xs text-mute lg:inline">{hostOf(game.site)}</span>}
        </div>
        <Toolbar
          layout={layout}
          setLayout={setLayout}
          zoom={zoom}
          setZoom={setZoom}
          allMuted={allMuted}
          toggleAllMuted={() => void bridge.setAllMuted(!allMuted)}
          count={list.length}
          onAdd={() => setDialog("add")}
          onResources={() => setDialog("resources")}
          onEdit={() => setDialog("edit")}
        />
      </div>

      {accounts === null ? (
        <div className="flex flex-1 items-center justify-center text-mute">
          <Loader2 className="size-5 animate-spin" aria-hidden />
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="card flex max-w-md flex-col items-center gap-3 p-8 text-center">
            <GameMark game={game} className="size-12 text-xl" />
            <h2 className="text-lg font-bold text-fg">{t(m.nenhumaConta, { nome: game.name })}</h2>
            <p className="text-sm text-mute">{t(m.adicioneAte, { n: MAX_ACCOUNTS })}</p>
            <button type="button" className="btn mt-1" data-active="true" onClick={() => setDialog("add")}>
              <Plus className="size-4" aria-hidden />
              {t(m.adicionarConta)}
            </button>
          </div>
        </div>
      ) : (
        <div className={`grid min-h-0 flex-1 gap-2 ${gridClass}`}>
          {visible.map((a) => {
            const i = list.indexOf(a);
            const name = nameOf(a, i, t);
            return (
              <section key={a.id} aria-label={name} className="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
                <header
                  className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-2"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    void openMenu(a, i, { x: e.clientX, y: e.clientY });
                  }}
                >
                  <span className="flex size-5 shrink-0 items-center justify-center rounded text-[10px] font-extrabold text-void" style={{ background: tintOf(a.id) }} aria-hidden>
                    {name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-fg" title={a.pageTitle || name}>
                    {name}
                  </span>
                  {a.loading && <Loader2 className="size-3.5 shrink-0 animate-spin text-mute" aria-label={t(m.carregando)} />}
                  <IconBtn label={a.muted ? t(m.ativarSom) : t(m.silenciar)} onClick={() => void bridge.setMuted(a.id, !a.muted)} active={a.audible && !a.muted}>
                    {a.muted ? <VolumeX className="size-3.5" aria-hidden /> : <Volume2 className="size-3.5" aria-hidden />}
                  </IconBtn>
                  <IconBtn label={t(m.recarregar)} onClick={() => void bridge.reload(a.id)}>
                    <RotateCw className="size-3.5" aria-hidden />
                  </IconBtn>
                  <IconBtn label={a.detached ? t(m.trazerPainel) : t(m.janelaPropria)} onClick={() => void (a.detached ? bridge.redock(a.id) : bridge.detach(a.id))}>
                    {a.detached ? <PictureInPicture2 className="size-3.5" aria-hidden /> : <ExternalLink className="size-3.5" aria-hidden />}
                  </IconBtn>
                  <IconBtn label={t(m.maisOpcoes)} onClick={() => void openMenu(a, i)}>
                    <MoreHorizontal className="size-3.5" aria-hidden />
                  </IconBtn>
                </header>
                <div ref={setSlotRef(a.id)} className="relative min-h-0 flex-1 bg-void/40">
                  {a.detached ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
                      <PictureInPicture2 className="size-7 text-info" aria-hidden />
                      <p className="text-sm text-mute">{t(m.janelaAberta)}</p>
                      <button type="button" className="btn" onClick={() => void bridge.redock(a.id)}>
                        {t(m.trazer)}
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="absolute inset-0 flex items-center justify-center text-mute">{!overlayHidden && <Loader2 className="size-5 animate-spin" aria-hidden />}</div>
                      {/* A página nativa some quando um menu/modal abre por cima; o retrato dela fica no lugar. */}
                      {overlayHidden && a.previewDataUrl && <img className="absolute inset-0 size-full object-fill" src={a.previewDataUrl} alt="" aria-hidden draggable={false} />}
                    </>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {dialogs}
    </div>
  );
}
