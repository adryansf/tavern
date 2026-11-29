/**
 * Textos do núcleo e dos jogos (erros e avisos mostrados na interface, notificações do Discord/Telegram) em
 * português, inglês e espanhol. Mesmo formato das mensagens da interface (apps/ui/src/lib/i18n.ts):
 *
 *   const m = msgs({
 *     semConta: { pt: "Conta não encontrada.", en: "Account not found.", es: "Cuenta no encontrada." },
 *     vendeu: { pt: "{nick} vendeu {qtd}×", en: "{nick} sold {qtd}×", es: "{nick} vendió {qtd}×" },
 *   });
 *   json(404, { error: tx(m.semConta) });
 *
 * O idioma é um só para o app (app de uma pessoa só): a interface informa a escolha em PUT /api/host/lang e ela
 * fica salva, valendo também para as notificações enviadas com a janela fechada.
 */
export type Lang = "pt" | "en" | "es";
export const LANGS: readonly Lang[] = ["pt", "en", "es"];
export const isLang = (v: unknown): v is Lang => typeof v === "string" && (LANGS as readonly string[]).includes(v);

export type TextVars = Record<string, string | number | null | undefined>;
type Text<V> = string | ((v: V) => string);
export type Msg<V = TextVars> = { pt: Text<V>; en: Text<V>; es: Text<V> };

/** Declara as mensagens de um arquivo (só ajuda o TypeScript; devolve o próprio objeto). */
export function msgs<T extends Record<string, Msg<any>>>(m: T): T {
  return m;
}

let current: Lang = "pt";
const listeners = new Set<(lang: Lang) => void>();

export const getLang = (): Lang => current;
export function setLang(lang: Lang): void {
  if (!isLang(lang) || lang === current) return;
  current = lang;
  for (const f of listeners) f(lang);
}
export function onLangChange(f: (lang: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

const LOCALES: Record<Lang, string> = { pt: "pt-BR", en: "en-US", es: "es-ES" };
/** Locale para Intl/toLocaleString do idioma atual. */
export const locale = (lang: Lang = current) => LOCALES[lang];

/** Traduz uma mensagem no idioma atual (ou no pedido), preenchendo `{variável}`. */
export function tx<V>(msg: Msg<V>, vars?: V, lang: Lang = current): string {
  const text = msg[lang] ?? msg.pt;
  if (typeof text === "function") return text((vars ?? {}) as V);
  const v = vars as TextVars | undefined;
  return v ? text.replace(/\{(\w+)\}/g, (all, k: string) => (v[k] === undefined || v[k] === null ? all : String(v[k]))) : text;
}
