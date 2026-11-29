import type { Lang } from '../i18n'

export const PAGES: ReadonlyArray<{
  id: 'home' | 'privacy' | 'privacyApp' | 'terms'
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
export function pagePath(id: (typeof PAGES)[number]['id'], lang: Lang): string {
  return PAGES.find((page) => page.id === id)![lang]
}
