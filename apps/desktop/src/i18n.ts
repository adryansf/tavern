/**
 * Idioma do processo principal (bandeja, menu do macOS, títulos de janelas do sistema). Segue a interface: a
 * página avisa pela ponte (`window.tavern.setLang`) e a escolha fica salva para a próxima abertura (a bandeja
 * aparece antes da página carregar). Sem escolha salva, usa o idioma do sistema.
 * Mesmo formato de mensagem da interface e do núcleo: `{ pt, en, es }`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type Lang = "pt" | "en" | "es";
export type Msg = { pt: string; en: string; es: string };
export const isLang = (v: unknown): v is Lang => v === "pt" || v === "en" || v === "es";

/** "pt-BR" → pt, "es-419" → es, qualquer outro → en. */
export function langFromLocale(loc: string | undefined): Lang {
  const l = (loc ?? "").toLowerCase();
  return l.startsWith("pt") ? "pt" : l.startsWith("es") ? "es" : "en";
}

let current: Lang = "pt";
let file: string | null = null;
const listeners = new Set<(lang: Lang) => void>();

/** Carrega a escolha salva (ou o idioma do sistema). */
export function initLang(path: string, systemLocale: string): Lang {
  file = path;
  try {
    const saved = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as { lang?: unknown }).lang : null;
    current = isLang(saved) ? saved : langFromLocale(systemLocale);
  } catch {
    current = langFromLocale(systemLocale);
  }
  return current;
}

export const getLang = (): Lang => current;

export function setLang(lang: unknown): void {
  if (!isLang(lang) || lang === current) return;
  current = lang;
  if (file) {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ lang }));
    } catch {
      /* fica só nesta sessão */
    }
  }
  for (const f of listeners) f(lang);
}

export function onLangChange(f: (lang: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Traduz no idioma atual, preenchendo `{variável}`. */
export function tx(msg: Msg, vars?: Record<string, string>): string {
  const s = msg[current] ?? msg.pt;
  return vars ? s.replace(/\{(\w+)\}/g, (all, k: string) => vars[k] ?? all) : s;
}
