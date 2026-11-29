import { describe, expect, test } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { LINKS, SITE_URL } from '../src/config.ts'
import { toReleaseInfo } from '../src/release/classify.ts'
import { PAGES, hrefFor } from '../src/seo/pages.ts'
import { pageHead, robotsTxt, sitemapXml, softwareApplicationJsonLd } from '../src/seo/head.ts'

describe('hrefFor', () => {
  test('raiz fica /, o resto ganha barra final', () => {
    expect(hrefFor('/')).toBe('/')
    expect(hrefFor('/en')).toBe('/en/')
    expect(hrefFor('/privacidade/app')).toBe('/privacidade/app/')
    expect(hrefFor('/en/terms/')).toBe('/en/terms/')
  })
})

describe('sitemap e robots', () => {
  test('sitemap tem as 8 URLs com alternates', () => {
    const xml = sitemapXml()
    for (const p of PAGES) {
      expect(xml).toContain(`<loc>${SITE_URL}${hrefFor(p.pt)}</loc>`)
      expect(xml).toContain(`<loc>${SITE_URL}${hrefFor(p.en)}</loc>`)
    }
    expect(xml.match(/<url>/g)).toHaveLength(8)
    expect(xml.match(/hreflang="x-default"/g)).toHaveLength(8)
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/en/privacy/app/"/>`)
    expect(xml).toContain(`<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/termos/"/>`)
    expect(xml).not.toMatch(/href="https:\/\/tavern\.adryanfreitas\.dev\/(en|termos|privacidade)"/)
  })
  test('robots aponta o sitemap', () => {
    expect(robotsTxt()).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`)
    expect(robotsTxt()).toContain('Allow: /')
  })
})

describe('pageHead', () => {
  test('pageHead home en', () => {
    const h = pageHead('home', 'en')
    expect(h.links).toContainEqual({ rel: 'canonical', href: `${SITE_URL}/en/` })
    expect(h.links).toContainEqual({ rel: 'alternate', hrefLang: 'x-default', href: `${SITE_URL}/` })
    expect(h.links).toContainEqual({ rel: 'alternate', hrefLang: 'pt-BR', href: `${SITE_URL}/` })
    expect(h.links).toContainEqual({ rel: 'alternate', hrefLang: 'en', href: `${SITE_URL}/en/` })
    expect(h.meta).toContainEqual({ property: 'og:image', content: `${SITE_URL}/og-en.png` })
    expect(h.meta).toContainEqual({ property: 'og:url', content: `${SITE_URL}/en/` })
    expect(h.meta).toContainEqual({ property: 'og:locale', content: 'en_US' })
    expect(h.meta).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' })
    expect(h.meta).toContainEqual({ title: 'Tavern — browser and idle games in one place' })
    expect(h.scripts).toBeUndefined()
  })
  test('página legal pt', () => {
    const h = pageHead('terms', 'pt')
    expect(h.links).toContainEqual({ rel: 'canonical', href: `${SITE_URL}/termos/` })
    expect(h.links).toContainEqual({ rel: 'alternate', hrefLang: 'en', href: `${SITE_URL}/en/terms/` })
    expect(h.links).toContainEqual({ rel: 'alternate', hrefLang: 'x-default', href: `${SITE_URL}/termos/` })
    expect(h.meta).toContainEqual({ property: 'og:image', content: `${SITE_URL}/og-pt.png` })
    expect(h.meta).toContainEqual({ title: 'Termos de uso — Tavern' })
  })
  test.each(PAGES.flatMap((p) => [[p.id, 'pt'] as const, [p.id, 'en'] as const]))(
    'descrição de %s/%s tem até 160 caracteres',
    (id, lang) => {
      const desc = pageHead(id, lang).meta.find((m) => 'name' in m && m.name === 'description')
      expect(desc).toBeDefined()
      expect((desc as { content: string }).content.length).toBeLessThanOrEqual(160)
    },
  )
  test('JSON-LD vira um script application/ld+json', () => {
    const jsonLd = softwareApplicationJsonLd(null)
    const h = pageHead('home', 'pt', { jsonLd })
    expect(h.scripts).toHaveLength(1)
    expect(h.scripts![0]!.type).toBe('application/ld+json')
    expect(JSON.parse(h.scripts![0]!.children)).toEqual(jsonLd)
  })
})

describe('softwareApplicationJsonLd', () => {
  test('com release', () => {
    const ld = softwareApplicationJsonLd(toReleaseInfo(fixture)) as Record<string, any>
    expect(ld['@context']).toBe('https://schema.org')
    expect(ld['@type']).toBe('SoftwareApplication')
    expect(ld.name).toBe('Tavern')
    expect(ld.operatingSystem).toBe('Windows 10+, macOS 12+, Linux')
    expect(ld.offers).toMatchObject({ '@type': 'Offer', price: '0' })
    expect(ld.license).toBe('https://www.gnu.org/licenses/gpl-3.0.html')
    expect(ld.softwareVersion).toBe('0.1.1')
    expect(ld.downloadUrl).toBe('https://github.com/adryansf/tavern/releases/tag/v0.1.1')
  })
  test('sem release: sem versão e download em releases/latest', () => {
    const ld = softwareApplicationJsonLd(null) as Record<string, any>
    expect(ld.softwareVersion).toBeUndefined()
    expect(ld.downloadUrl).toBe(LINKS.releasesLatest)
  })
})
