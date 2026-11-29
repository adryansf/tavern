import { useCallback, useSyncExternalStore } from "react";
import { type Lang, itemLabel } from "./itemNames";

export type { Lang };

/**
 * Idioma do app: um só, para a interface inteira e para os nomes dos itens do jogo (os mesmos três idiomas do
 * jogo). Na primeira abertura segue o idioma do sistema; depois vale a escolha em Configurações.
 * Textos da interface: veja lib/i18n.ts.
 */
export const LANGS: { id: Lang; nome: string; htmlLang: string }[] = [
  { id: "pt", nome: "Português", htmlLang: "pt-BR" },
  { id: "en", nome: "English", htmlLang: "en" },
  { id: "es", nome: "Español", htmlLang: "es" },
];

const KEY = "tavern.lang";
const valid = (v: unknown): v is Lang => LANGS.some((l) => l.id === v);

/** Idioma do sistema: português e espanhol quando for o caso; qualquer outro vira inglês. */
export function detectLang(languages: readonly string[] = typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : []): Lang {
  for (const raw of languages) {
    const l = (raw || "").toLowerCase();
    if (l.startsWith("pt")) return "pt";
    if (l.startsWith("es")) return "es";
    if (l.startsWith("en")) return "en";
  }
  return "en";
}

let current: Lang = "pt";
try {
  const saved = localStorage.getItem(KEY);
  current = valid(saved) ? saved : detectLang();
} catch {
  current = detectLang();
}

/** Avisa quem vive fora da página: o <html lang> e o app desktop (bandeja, menus e janelas do sistema). */
function broadcast() {
  if (typeof document !== "undefined") document.documentElement.lang = LANGS.find((l) => l.id === current)?.htmlLang ?? "pt-BR";
  try {
    window.tavern?.setLang?.(current);
  } catch {
    /* fora do desktop */
  }
}
broadcast();

/** Idioma atual (fora de componentes). */
export const getLang = (): Lang => current;

const subs = new Set<() => void>();

/** Troca o idioma do app na hora (sem recarregar) e lembra a escolha neste computador. */
export function setLang(v: Lang) {
  if (!valid(v)) return;
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* ignora */
  }
  if (v === current) return;
  current = v;
  broadcast();
  subs.forEach((f) => f());
}

/** Avisa a cada troca (ex.: o núcleo, que escreve erros e notificações no idioma escolhido). */
export function onLangChange(cb: (lang: Lang) => void): () => void {
  const f = () => cb(current);
  subs.add(f);
  return () => subs.delete(f);
}

export const useLang = (): Lang =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => current,
  );

/**
 * Função que devolve o nome do item no idioma escolhido. Quem a usa re-renderiza sozinho quando o idioma
 * muda; a função muda de identidade junto, então serve como dependência de useMemo.
 */
export function useItemLabel() {
  const lang = useLang();
  return useCallback((name: string | null | undefined, id?: number | null) => itemLabel(name, lang, id), [lang]);
}
