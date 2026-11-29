import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Header } from '../src/components/Header'
import { LINKS } from '../src/config'

test.each([
  ['pt', 'Tavern no GitHub', 'Discord do Tavern'],
  ['en', 'Tavern on GitHub', 'Tavern Discord'],
] as const)('cabeçalho %s tem ícones do GitHub e do Discord com nome acessível', (lang, github, discord) => {
  const html = renderToString(<Header lang={lang} />)
  expect(html).toContain(`href="${LINKS.github}" aria-label="${github}"`)
  expect(html).toContain(`href="${LINKS.discord}" aria-label="${discord}"`)
  // GitHub, Discord e o ícone do botão de menu.
  expect(html.match(/<svg [^>]*aria-hidden="true"/g)).toHaveLength(3)
})

test.each([
  ['pt', 'Jogos'],
  ['en', 'Games'],
] as const)('cabeçalho %s leva às seções da home, incluindo a de jogos', (lang, games) => {
  const html = renderToString(<Header lang={lang} />)
  const anchors = [...html.matchAll(/<a href="#([a-z]+)">/g)].map((m) => m[1])
  expect(anchors).toEqual(['recursos', 'jogos', 'download', 'comunidade', 'apoie'])
  expect(html).toContain(`<a href="#jogos">${games}</a>`)
})

test.each([
  ['pt', 'Abrir menu'],
  ['en', 'Open menu'],
] as const)('cabeçalho %s tem botão de menu recolhível ligado à navegação, começando fechado', (lang, label) => {
  const html = renderToString(<Header lang={lang} />)
  expect(html).toContain('<nav id="site-nav" class="site-nav"')
  expect(html).toMatch(
    new RegExp(`<button type="button" class="menu-toggle" aria-expanded="false" aria-controls="site-nav" aria-label="${label}"`),
  )
})
