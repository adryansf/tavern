import { MessagesSquare, PictureInPicture2, X } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ChatPanel } from "@/components/ChatPanel";
import { totalUnread, useChat } from "@/lib/chat";
import { useHideDeckViews } from "@/lib/deckOverlay";
import { msgs, tr, useT } from "@/lib/i18n";
import { closeChatWindow, openChatWindow, popoutKind, useChatWindow } from "@/lib/popout";
import { useEscape } from "@/lib/escape";

const m = msgs({
  fechar: { pt: "Fechar o chat", en: "Close chat", es: "Cerrar el chat" },
  abrirNovas: { pt: "Abrir o chat ({n} mensagens novas)", en: "Open chat ({n} new messages)", es: "Abrir el chat ({n} mensajes nuevos)" },
  abrir: { pt: "Abrir o chat", en: "Open chat", es: "Abrir el chat" },
  chat: { pt: "Chat", en: "Chat", es: "Chat" },
  popFlutuante: {
    pt: "Destacar o chat (janela flutuante, fica por cima de outros programas)",
    en: "Pop out chat (floating window, stays on top of other apps)",
    es: "Desacoplar el chat (ventana flotante, queda encima de otros programas)",
  },
  popJanela: { pt: "Destacar o chat numa janela", en: "Pop out chat into a window", es: "Desacoplar el chat en una ventana" },
  aParte: { pt: "O chat está numa janela à parte.", en: "Chat is open in a separate window.", es: "El chat está en una ventana aparte." },
  trazer: { pt: "Trazer de volta", en: "Bring back", es: "Traer de vuelta" },
  chatJogo: { pt: "Chat do jogo", en: "Game chat", es: "Chat del juego" },
});

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Largura do painel do chat quando ele empurra o conteúdo (telas largas). */
const WIDE_PANEL_W = "360px";
/** wide: coluna fixa à direita que empurra o conteúdo (≥1600px) · drawer: gaveta por cima (telas médias) · mobile: aba cheia. */
export type DockMode = "wide" | "drawer" | "mobile";
const QUERIES = { wide: "(min-width: 1600px)", drawer: "(min-width: 640px)" } as const;
const modeNow = (): DockMode => (matchMedia(QUERIES.wide).matches ? "wide" : matchMedia(QUERIES.drawer).matches ? "drawer" : "mobile");

export function useDockMode(): DockMode {
  const [mode, setMode] = useState<DockMode>(modeNow);
  useEffect(() => {
    const list = [matchMedia(QUERIES.wide), matchMedia(QUERIES.drawer)];
    const on = () => setMode(modeNow());
    list.forEach((m) => m.addEventListener("change", on));
    return () => list.forEach((m) => m.removeEventListener("change", on));
  }, []);
  return mode;
}

const KEY_OPEN = "chat.open";
const readOpen = () => {
  try {
    return localStorage.getItem(KEY_OPEN) === "1";
  } catch {
    return false;
  }
};

/** Aberto/fechado do chat lateral: estado único, para o botão da barra superior e o painel concordarem. */
let dockOpen = readOpen();
const dockSubs = new Set<() => void>();
export function setDockOpen(v: boolean) {
  dockOpen = v;
  try {
    localStorage.setItem(KEY_OPEN, v ? "1" : "0");
  } catch {
    /* sem armazenamento */
  }
  dockSubs.forEach((f) => f());
}
export function useDockOpen() {
  return useSyncExternalStore(
    (f) => {
      dockSubs.add(f);
      return () => dockSubs.delete(f);
    },
    () => dockOpen,
  );
}

/** Botão "Chat" da barra superior (computador): abre e fecha o painel lateral e mostra as não lidas. */
export function ChatToggle() {
  const t = useT();
  const open = useDockOpen();
  const unread = totalUnread(useChat());
  return (
    <button
      type="button"
      data-chat-dock
      onClick={() => setDockOpen(!open)}
      aria-expanded={open}
      aria-controls="chat-dock-panel"
      aria-label={open ? t(m.fechar) : unread.n ? t(m.abrirNovas, { n: unread.n }) : t(m.abrir)}
      className="btn relative"
      data-active={open || undefined}
    >
      <MessagesSquare className="size-4" aria-hidden />
      <span>{t(m.chat)}</span>
      {unread.n > 0 && !open && (
        <span className={`tnum -mr-1 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-void ${unread.mention ? "bg-danger" : "bg-brand"}`} aria-hidden>
          {unread.n > 99 ? "99+" : unread.n}
        </span>
      )}
    </button>
  );
}

const popLabel = () => (popoutKind() === "floating" ? tr(m.popFlutuante) : tr(m.popJanela));

/** No lugar do chat enquanto ele está numa janela própria. */
function PoppedNotice({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div className="flex h-full flex-col">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-line pl-4 pr-2 sm:h-16">
        <h2 className="min-w-0 truncate text-base font-bold sm:text-lg">{t(m.chat)}</h2>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-full text-mute transition-colors hover:bg-raised hover:text-fg"
          aria-label={t(m.fechar)}
          title={t(m.fechar)}
        >
          <X className="size-4" aria-hidden />
        </button>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-5 text-center">
        <PictureInPicture2 className="size-8 text-mute" aria-hidden />
        <p className="text-sm text-mute">{t(m.aParte)}</p>
        <button type="button" className="btn" onClick={closeChatWindow}>
          {t(m.trazer)}
        </button>
      </div>
    </div>
  );
}

/**
 * Chat lateral, sempre pela borda direita. Largo: coluna fixa que empurra o conteúdo (variável --chat-w).
 * Médio: gaveta por cima do conteúdo, abaixo da barra superior para não cobrir as ações do cabeçalho. Só `transform` anima.
 */
export function ChatDock({ mode }: { mode: Exclude<DockMode, "mobile"> }) {
  const t = useT();
  const open = useDockOpen();
  const popped = useChatWindow() !== null;
  const wide = mode === "wide";
  useHideDeckViews(!wide && open);

  useEscape(() => setDockOpen(false), open);

  // Na gaveta, tocar fora fecha (na coluna larga o conteúdo continua em uso ao lado).
  useEffect(() => {
    if (!open || wide) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest("[data-chat-dock]")) setDockOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open, wide]);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--chat-w", wide && open ? WIDE_PANEL_W : "0px");
    return () => root.setProperty("--chat-w", "0px");
  }, [wide, open]);

  const panelW = wide ? WIDE_PANEL_W : "min(380px, calc(100vw - 56px))";
  return (
    <div
      id="chat-dock-panel"
      data-chat-dock
      role="dialog"
      aria-label={t(m.chatJogo)}
      aria-hidden={!open}
      className={`fixed bottom-0 right-0 z-40 hidden flex-col overflow-hidden border-l border-line bg-surface sm:flex ${wide ? "" : "shadow-[-16px_12px_24px_-12px_rgb(0_0_0/0.6)]"}`}
      style={{
        top: wide ? 0 : "var(--header-h, 4rem)",
        width: panelW,
        transform: open ? "translateX(0)" : "translateX(100%)",
        visibility: open ? "visible" : "hidden",
        transition: `transform 360ms ${EASE}, visibility 0s ${open ? "0s" : "360ms"}`,
      }}
    >
      {popped ? <PoppedNotice onClose={() => setDockOpen(false)} /> : <ChatPanel active={open} onClose={() => setDockOpen(false)} onPopout={() => void openChatWindow()} popoutLabel={popLabel()} />}
    </div>
  );
}

/** Desenha o chat dentro da janela destacada (mesma página, mesmo estado: só muda onde aparece). */
export function ChatPopoutHost() {
  const win = useChatWindow();
  if (!win) return null;
  return createPortal(
    <div className="flex h-screen flex-col" style={{ background: "rgb(var(--surface))" }}>
      <ChatPanel active onClose={closeChatWindow} />
    </div>,
    win.document.body,
  );
}

/** Celular: o chat ocupa a aba inteira, com o campo de mensagem preso embaixo. */
export function ChatView() {
  return (
    <div className="card overflow-hidden" style={{ height: "calc(100dvh - 10.5rem - env(safe-area-inset-top) - env(safe-area-inset-bottom))", minHeight: 320 }}>
      <ChatPanel active />
    </div>
  );
}
