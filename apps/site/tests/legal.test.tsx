import { renderToString } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { LegalPage } from '../src/components/LegalPage.tsx'
import { NotFoundPage } from '../src/components/NotFoundPage.tsx'
import { Footer } from '../src/components/Footer.tsx'
import { Header } from '../src/components/Header.tsx'

const EVENTS = [
  '$pageview',
  'download_clicked',
  'discord_clicked',
  'github_clicked',
  'support_clicked',
  'language_switched',
]
const PROPS = ['lang', 'os', 'arch', 'format', 'version', 'detected', 'location', 'platform', 'to']

describe('documentos do app', () => {
  test('/en/privacy/app avisa que o documento oficial está em português', () => {
    const html = renderToString(<LegalPage id="privacyApp" lang="en" />)
    expect(html).toContain('The official document is available in Portuguese only.')
    expect(html).toMatch(/<div[^>]*lang="pt-BR"[^>]*>[\s\S]*Aviso de Privacidade do Tavern/)
    expect(html).toContain('class="site-header"')
    expect(html).toContain('class="site-footer"')
  })
  test('/en/terms também avisa e /termos não', () => {
    expect(renderToString(<LegalPage id="terms" lang="en" />)).toContain(
      'The official document is available in Portuguese only.',
    )
    const pt = renderToString(<LegalPage id="terms" lang="pt" />)
    expect(pt).toContain('Termos de Uso do Tavern')
    expect(pt).not.toContain('Portuguese only')
    expect(pt).not.toContain('apenas em português')
  })
  test('links relativos dos documentos viram páginas do site ou do GitHub', () => {
    const pt = renderToString(<LegalPage id="terms" lang="pt" />)
    expect(pt).toContain('href="https://github.com/adryansf/tavern/blob/main/LICENSE"')
    expect(pt).toContain('href="/privacidade/app/"')
    expect(pt).not.toMatch(/href="(\.\.\/LICENSE|PRIVACY\.md)"/)
    expect(renderToString(<LegalPage id="terms" lang="en" />)).toContain('href="/en/privacy/app/"')
  })
})

describe('aviso de privacidade do site', () => {
  test.each(['pt', 'en'] as const)('%s lista eventos, propriedades e armazenamento local', (lang) => {
    const html = renderToString(<LegalPage id="privacy" lang={lang} />)
    for (const name of [...EVENTS, ...PROPS]) expect(html).toContain(`<code>${name}</code>`)
    expect(html).toContain('<code>tavern-site:consent</code>')
    expect(html).toContain('<code>tavern-site:lang-banner</code>')
    expect(html).toContain('<table>')
    expect(html).toContain('contato@adryanfreitas.dev')
    expect(html).toContain('https://posthog.com/privacy')
    expect(html).toContain('https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement')
    expect(html).toContain('1.0')
  })
  test('cada idioma linka o aviso do app do próprio idioma', () => {
    expect(renderToString(<LegalPage id="privacy" lang="pt" />)).toContain('href="/privacidade/app/"')
    const en = renderToString(<LegalPage id="privacy" lang="en" />)
    expect(en).toContain('href="/en/privacy/app/"')
    expect(en).toContain('Portuguese version prevails')
    expect(en).not.toMatch(/<div[^>]*lang="pt-BR"/)
  })
})

describe('links internos com barra final', () => {
  test('seletor de idioma e rodapé', () => {
    expect(renderToString(<Header lang="en" path="/en/terms" />)).toContain('href="/termos/"')
    expect(renderToString(<Header lang="pt" />)).toContain('href="/en/"')
    const footer = renderToString(<Footer lang="en" />)
    expect(footer).toContain('href="/en/privacy/"')
    expect(footer).toContain('href="/en/terms/"')
  })
})

test('404 bilíngue com links para as duas páginas iniciais', () => {
  const html = renderToString(<NotFoundPage />)
  expect(html).toContain('Página não encontrada')
  expect(html).toContain('Page not found')
  expect(html).toContain('href="/"')
  expect(html).toContain('href="/en/"')
})
