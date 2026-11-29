import { useSyncExternalStore } from "react";

/**
 * Menu lateral recolhido (só ícones) ou expandido, no computador (≥1024px). Abaixo disso ele já é sempre um trilho de ícones.
 * Recolhido, a classe `nav-collapsed` vai no <html>: ela troca --sidebar-w (largura do menu e recuo do conteúdo)
 * e liga a variante `rail:` do Tailwind (veja tailwind.config.js). Fica salvo neste computador e é aplicado antes do primeiro desenho.
 */
const KEY = "tavern.navCollapsed";
const listeners = new Set<() => void>();

const read = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

let collapsed = read();
const apply = () => document.documentElement.classList.toggle("nav-collapsed", collapsed);
apply();

export function setNavCollapsed(v: boolean) {
  collapsed = v;
  apply();
  try {
    localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
  for (const l of listeners) l();
}

export const toggleNavCollapsed = () => setNavCollapsed(!collapsed);

export function useNavCollapsed() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => collapsed,
  );
}
