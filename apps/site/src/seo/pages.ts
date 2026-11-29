import type { Lang } from '../i18n/index.ts'

export type PageId = 'home' | 'privacy' | 'privacyApp' | 'terms'

export const PAGES: ReadonlyArray<{
  id: PageId
  pt: string
  en: string
}> = [
  { id: 'home', pt: '/', en: '/en' },
  { id: 'privacy', pt: '/privacidade', en: '/en/privacy' },
  { id: 'privacyApp', pt: '/privacidade/app', en: '/en/privacy/app' },
  { id: 'terms', pt: '/termos', en: '/en/terms' },
]

function normalize(path: string): string {
  const clean = path.split(/[?#]/)[0] ?? ''
  const trimmed = clean.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/** Rota equivalente no outro idioma (sem barra final); desconhecida → home do idioma. */
export function alternatePath(path: string, to: Lang): string {
  const p = normalize(path)
  const page = PAGES.find((x) => x.pt === p || x.en === p)
  return page ? page[to] : PAGES[0]![to]
}

/** Caminho de uma página no idioma pedido. */
export function pagePath(id: PageId, lang: Lang): string {
  return PAGES.find((page) => page.id === id)![lang]
}

/**
 * `href` público de uma rota: o GitHub Pages serve cada página pré-renderizada como diretório (`/en/`) e redireciona
 * `/en` → `/en/`. Links, canonical, hreflang e sitemap usam esta forma; a raiz continua `/`.
 */
export function hrefFor(path: string): string {
  const p = normalize(path)
  return p === '/' ? '/' : `${p}/`
}
