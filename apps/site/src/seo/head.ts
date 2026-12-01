// Metadados de busca e compartilhamento: <head> de cada rota, sitemap.xml, robots.txt e JSON-LD.
// Importável pelo Node puro (scripts/sitemap.ts): só imports com extensão `.ts` e tipos apagáveis.
import { LINKS, SITE_URL } from '../config.ts'
import { dict, htmlLang, type Lang } from '../i18n/index.ts'
import type { ReleaseInfo } from '../release/classify.ts'
import { OG_HEIGHT, OG_WIDTH, ogCard, ogImageUrl } from './og.ts'
import { PAGES, hrefFor, pagePath, type PageId } from './pages.ts'

export type HeadMeta =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
export type HeadLink = { rel: string; href: string; hrefLang?: string }
export type HeadScript = { type: string; children: string }

const LANGS: readonly Lang[] = ['pt', 'en']
const OG_LOCALE: Record<Lang, string> = { pt: 'pt_BR', en: 'en_US' }

/** URL absoluta e canônica de uma página (barra final fora da raiz). */
export function pageUrl(id: PageId, lang: Lang): string {
  return `${SITE_URL}${hrefFor(pagePath(id, lang))}`
}

function texts(id: PageId, lang: Lang): { title: string; description: string } {
  const t = dict(lang)
  switch (id) {
    case 'home':
      return { title: t.meta.title, description: t.meta.description }
    case 'privacy':
      return { title: `${t.legal.privacyTitle} — Tavern`, description: t.legal.privacyDescription }
    case 'privacyApp':
      return { title: `${t.legal.privacyAppTitle} — Tavern`, description: t.legal.privacyAppDescription }
    case 'terms':
      return { title: `${t.legal.termsTitle} — Tavern`, description: t.legal.termsDescription }
  }
}

/** `<script type="application/ld+json">`: `<` escapado para o JSON nunca fechar a tag. */
function jsonLdScript(data: object): HeadScript {
  return { type: 'application/ld+json', children: JSON.stringify(data).replace(/</g, '\\u003c') }
}

export function pageHead(
  id: PageId,
  lang: Lang,
  extra?: { jsonLd?: object },
): { meta: HeadMeta[]; links: HeadLink[]; scripts?: HeadScript[] } {
  const { title, description } = texts(id, lang)
  const url = pageUrl(id, lang)
  const image = ogImageUrl(id, lang)
  const imageAlt = ogCard(id, lang).alt
  const other: Lang = lang === 'pt' ? 'en' : 'pt'
  const meta: HeadMeta[] = [
    { title },
    { name: 'description', content: description },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: 'Tavern' },
    { property: 'og:title', content: title },
    { property: 'og:description', content: description },
    { property: 'og:url', content: url },
    { property: 'og:locale', content: OG_LOCALE[lang] },
    { property: 'og:locale:alternate', content: OG_LOCALE[other] },
    { property: 'og:image', content: image },
    { property: 'og:image:type', content: 'image/png' },
    { property: 'og:image:width', content: String(OG_WIDTH) },
    { property: 'og:image:height', content: String(OG_HEIGHT) },
    { property: 'og:image:alt', content: imageAlt },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'twitter:title', content: title },
    { name: 'twitter:description', content: description },
    { name: 'twitter:image', content: image },
    { name: 'twitter:image:alt', content: imageAlt },
  ]
  const links: HeadLink[] = [
    { rel: 'canonical', href: url },
    ...LANGS.map((l) => ({ rel: 'alternate', hrefLang: htmlLang(l), href: pageUrl(id, l) })),
    { rel: 'alternate', hrefLang: 'x-default', href: pageUrl(id, 'pt') },
  ]
  // Páginas internas ganham trilha (Início › página) nos resultados de busca.
  const jsonLd = [...(extra?.jsonLd ? [extra.jsonLd] : []), ...(id === 'home' ? [] : [breadcrumbJsonLd(id, lang)])]
  return jsonLd.length > 0 ? { meta, links, scripts: jsonLd.map(jsonLdScript) } : { meta, links }
}

/** `BreadcrumbList` de uma página interna: Tavern (home do idioma) › título da página. */
export function breadcrumbJsonLd(id: PageId, lang: Lang): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Tavern', item: pageUrl('home', lang) },
      { '@type': 'ListItem', position: 2, name: ogCard(id, lang).title, item: pageUrl(id, lang) },
    ],
  }
}

/** `<head>` da página 404 (prerenderizada em 404.html e mostrada em qualquer endereço desconhecido). */
export const NOT_FOUND_META: HeadMeta[] = [
  { title: 'Página não encontrada · Page not found — Tavern' },
  { name: 'robots', content: 'noindex' },
]

/** Dados estruturados da home (`SoftwareApplication`). Sem release: sem versão e download em releases/latest. */
export function softwareApplicationJsonLd(release: ReleaseInfo | null, lang: Lang): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Tavern',
    url: pageUrl('home', lang),
    inLanguage: htmlLang(lang),
    description: dict(lang).meta.description,
    applicationCategory: 'GameApplication',
    operatingSystem: 'Windows 10+, macOS 12+, Linux',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
    license: 'https://www.gnu.org/licenses/gpl-3.0.html',
    ...(release ? { softwareVersion: release.version } : {}),
    downloadUrl: release ? release.url : LINKS.releasesLatest,
    image: `${SITE_URL}/512x512.png`,
    screenshot: `${SITE_URL}/images/contas.png`,
    author: { '@type': 'Person', name: 'Adryan Freitas', url: 'https://github.com/adryansf' },
  }
}

export function sitemapXml(): string {
  const urls = PAGES.flatMap((page) =>
    LANGS.map((lang) => {
      const alternates = [
        ...LANGS.map((l) => [htmlLang(l), pageUrl(page.id, l)]),
        ['x-default', pageUrl(page.id, 'pt')],
      ]
        .map(([hreflang, href]) => `    <xhtml:link rel="alternate" hreflang="${hreflang}" href="${href}"/>`)
        .join('\n')
      return `  <url>\n    <loc>${pageUrl(page.id, lang)}</loc>\n${alternates}\n  </url>`
    }),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

export function robotsTxt(): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\n`
}
