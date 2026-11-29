import { useEffect, useSyncExternalStore } from "react";

/**
 * Conta quantas camadas HTML de sobreposição (modais, confirm, dropdowns, gaveta do chat/Mais)
 * estão abertas agora. Quando > 0, o Deck oculta os `WebContentsView` nativos do Electron para
 * nenhum painel do jogo cobrir menus ou diálogos da interface.
 */
let activeOverlays = 0;
const subs = new Set<() => void>();

function notify() {
  subs.forEach((f) => f());
}

export function useDeckOverlayHidden(): boolean {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => activeOverlays > 0,
  );
}

export function useHideDeckViews(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    activeOverlays += 1;
    if (activeOverlays === 1) notify();
    return () => {
      activeOverlays = Math.max(0, activeOverlays - 1);
      if (activeOverlays === 0) notify();
    };
  }, [active]);
}
