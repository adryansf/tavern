/**
 * Traduções da interface (português, inglês e espanhol).
 *
 * Cada arquivo declara as próprias mensagens, ao lado do código que as usa, nos três idiomas:
 *
 *   const m = msgs({
 *     salvar: { pt: "Salvar", en: "Save", es: "Guardar" },
 *     contas: { pt: "{n} contas conectadas", en: "{n} accounts connected", es: "{n} cuentas conectadas" },
 *     aviso: {   // texto com marcação: uma função que recebe as variáveis e devolve JSX (só em .tsx)
 *       pt: (v: { nome: string }) => <>A conta <b>{v.nome}</b> saiu.</>,
 *       en: (v: { nome: string }) => <>The account <b>{v.nome}</b> left.</>,
 *       es: (v: { nome: string }) => <>La cuenta <b>{v.nome}</b> salió.</>,
 *     },
 *   });
 *
 *   function Tela() {
 *     const t = useT();          // re-renderiza quando o idioma muda
 *     return <button title={t(m.salvar)}>{t(m.contas, { n: 3 })}</button>;
 *   }
 *
 * Fora de componentes (funções em lib/), use `tr(m.x)`: lê o idioma atual na hora da chamada.
 * O TypeScript recusa uma mensagem sem algum dos três idiomas.
 *
 * Plural: use uma função, ex. `pt: (v: { n: number }) => (v.n === 1 ? "1 conta" : `${v.n} contas`)`.
 * Datas e números: use `locale()` / `useLocale()` ("pt-BR", "en-US", "es-ES") em vez de "pt-BR" fixo.
 */
import type { ReactNode } from "react";
import { getLang, useLang, type Lang } from "./lang";

export type { Lang };

/** Variáveis de uma mensagem. */
export type Vars = Record<string, string | number | null | undefined>;

type StrText<V> = string | ((v: V) => string);
type NodeText<V> = ReactNode | ((v: V) => ReactNode);

/** Mensagem só de texto (serve para title, aria-label, placeholder...). */
export type StrMsg<V = Vars> = { pt: StrText<V>; en: StrText<V>; es: StrText<V> };
/** Mensagem que pode ter marcação (JSX). */
export type Msg<V = Vars> = { pt: NodeText<V>; en: NodeText<V>; es: NodeText<V> };

/** Declara as mensagens de um arquivo (só ajuda o TypeScript; devolve o próprio objeto). */
export function msgs<T extends Record<string, Msg<any>>>(m: T): T {
  return m;
}

const fill = (s: string, v: Vars | undefined) =>
  v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (v[k] === undefined || v[k] === null ? all : String(v[k]))) : s;

function pick(msg: Msg<any>, lang: Lang, vars?: unknown): ReactNode {
  const text = msg[lang] ?? msg.pt;
  if (typeof text === "function") return (text as (v: unknown) => ReactNode)(vars ?? {});
  return typeof text === "string" ? fill(text, vars as Vars | undefined) : text;
}

export interface Translate {
  <V>(msg: StrMsg<V>, vars?: V): string;
  <V>(msg: Msg<V>, vars?: V): ReactNode;
}

/** Traduz no idioma atual (fora de componentes). Dentro de componentes prefira `useT()`, que re-renderiza. */
export const tr: Translate = ((msg: Msg<any>, vars?: unknown) => pick(msg, getLang(), vars)) as Translate;

// Um tradutor por idioma: a função só muda de identidade quando o idioma muda (serve como dependência de useMemo).
const translators = {} as Record<Lang, Translate>;
const translatorFor = (lang: Lang): Translate =>
  (translators[lang] ??= ((msg: Msg<any>, vars?: unknown) => pick(msg, lang, vars)) as Translate);

/**
 * Tradutor para componentes: o componente re-renderiza quando a pessoa troca o idioma. A função é a mesma enquanto
 * o idioma não muda, então pode entrar nas dependências de useMemo/useCallback.
 */
export function useT(): Translate {
  return translatorFor(useLang());
}

const LOCALES: Record<Lang, string> = { pt: "pt-BR", en: "en-US", es: "es-ES" };

/** Locale para Intl/toLocaleString do idioma atual ("pt-BR", "en-US", "es-ES"). */
export const locale = (lang: Lang = getLang()) => LOCALES[lang];

/** Locale do idioma atual, re-renderizando quando ele muda. */
export function useLocale(): string {
  return LOCALES[useLang()];
}
