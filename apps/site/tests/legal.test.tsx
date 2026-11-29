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
    expect(html).toContain(
      lang === 'pt'
        ? '<strong>Versão:</strong> 1.0 · <strong>Atualizado em:</strong> 29 de novembro de 2026'
        : '<strong>Version:</strong> 1.0 · <strong>Updated:</strong> November 29, 2026',
    )
  })
  test.each(['pt', 'en'] as const)('%s cita URL, user agent e identificadores aleatórios não guardados', (lang) => {
    const html = renderToString(<LegalPage id="privacy" lang={lang} />)
    if (lang === 'pt') {
      expect(html).toContain('o endereço da página (URL, domínio e caminho)')
      expect(html).toContain('<em>user agent</em> do navegador')
      expect(html).toContain('identificadores aleatórios (de visitante, de sessão, de janela e de visualização de página)')
      expect(html).toContain('criados quando as estatísticas começam')
      expect(html).toContain('o idioma do navegador')
      expect(html).toContain('O fuso horário do navegador não é enviado.')
      expect(html).toContain('o PostHog não deixa nada guardado no seu navegador')
      expect(html).toContain('nenhum identificador é guardado entre visitas')
    } else {
      expect(html).toContain('the page address (URL, host and path)')
      expect(html).toContain('user agent (which gives the browser, operating system and device type)')
      expect(html).toContain('random identifiers (visitor, session, window and page view)')
      expect(html).toContain('created when statistics start')
      expect(html).toContain('the browser language')
      expect(html).toContain('time zone is not sent.')
      expect(html).toContain('PostHog leaves nothing stored in your browser')
      expect(html).toContain('no identifier is kept between visits')
    }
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
  expect(html).toContain('class="site-footer"')
  // Os testes rodam sem VITE_POSTHOG_SITE_KEY: sem estatísticas, o botão de preferências não existe (ver footer.test).
  expect(html).not.toContain('Preferências de privacidade')
})
