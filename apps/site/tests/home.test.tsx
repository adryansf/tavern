import { renderToString } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { toReleaseInfo, type ReleaseInfo } from '../src/release/classify.ts'
import { LINKS } from '../src/config.ts'
import { HomePage } from '../src/components/HomePage.tsx'
import { AUTOMATED_GAMES } from '../src/games.ts'
import { LanguageBanner } from '../src/components/LanguageBanner.tsx'
import { langFromPath } from '../src/i18n/index.ts'

const state = vi.hoisted(() => ({ release: null as ReleaseInfo | null }))
vi.mock('../src/release/data.ts', () => ({
  get release() {
    return state.release
  },
}))

beforeEach(() => {
  state.release = toReleaseInfo(fixture)
})

test.each(['pt', 'en'] as const)('home %s tem todos os links externos e seções', (lang) => {
  const html = renderToString(<HomePage lang={lang} />)
  for (const url of Object.values(LINKS)) expect(html).toContain(url.replace(/&/g, '&amp;'))
  for (const id of ['recursos', 'jogos', 'download', 'comunidade', 'apoie']) expect(html).toContain(`id="${id}"`)
  expect(html).toContain('0.1.1')
  expect(html).not.toMatch(/fonts\.googleapis|cdn\./)
})

test('sem release: botões vão para releases/latest e não mostram versão', () => {
  state.release = null
  for (const lang of ['pt', 'en'] as const) {
    const html = renderToString(<HomePage lang={lang} />)
    expect(html).toContain(LINKS.releasesLatest)
    expect(html).not.toContain('0.1.1')
    expect(html).not.toContain('/releases/tag/')
  }
})

test('imagens têm dimensões e alt; só a do hero carrega sem lazy', () => {
  const html = renderToString(<HomePage lang="pt" />)
  const imgs = html.match(/<img [^>]*>/g) ?? []
  const shots = imgs.filter((tag) => tag.includes('class="shot"'))
  expect(shots).toHaveLength(6)
  // Cada captura tem uma cópia ampliada num <dialog>, que só carrega ao abrir.
  const zoomed = imgs.filter((tag) => tag.includes('class="lightbox__img"'))
  expect(zoomed).toHaveLength(6)
  for (const tag of zoomed) expect(tag).toContain('loading="lazy"')
  for (const tag of shots) {
    expect(tag).toMatch(/width="\d+"/)
    expect(tag).toMatch(/height="\d+"/)
    expect(tag).toMatch(/alt="[^"]+"/)
  }
  expect(shots.filter((tag) => !tag.includes('loading="lazy"'))).toEqual([
    expect.stringContaining('/images/contas.png'),
  ])
})

test('faixa de idioma não aparece no HTML pré-renderizado', () => {
  expect(renderToString(<LanguageBanner />)).toBe('')
})

test.each([
  ['/', 'pt'],
  ['/privacidade', 'pt'],
  ['/en', 'en'],
  ['/en/', 'en'],
  ['/en/privacy/app', 'en'],
  ['/entrar', 'pt'],
])('langFromPath(%s) = %s', (path, lang) => expect(langFromPath(path)).toBe(lang))

test('capturas abrem ampliadas e o hero não repete o emblema', () => {
  const html = renderToString(<HomePage lang="en" />)
  expect(html.match(/<button type="button" class="shot-btn" aria-label="Enlarge image: [^"]+"/g)).toHaveLength(6)
  expect(html.match(/<dialog class="lightbox"/g)).toHaveLength(6)
  expect(html).not.toContain('hero__crest')
})

test('"outros sistemas" fica na linha de baixo do hero, não colado ao botão de download', () => {
  const html = renderToString(<HomePage lang="pt" />)
  const meta = html.match(/<p class="hero__meta">([\s\S]*?)<\/p>/)?.[1] ?? ''
  expect(meta).toContain('<a href="#download">Outros sistemas e formatos</a>')
  const actions = html.match(/<div class="hero__actions">([\s\S]*?)<\/div>/)?.[1] ?? ''
  expect(actions).not.toContain('Outros sistemas')
})

test.each(['pt', 'en'] as const)('seção de jogos (%s): uma entrada por jogo e convite para pedir o próximo no Discord', (lang) => {
  const html = renderToString(<HomePage lang={lang} />)
  const section = html.match(/<section id="jogos"[\s\S]*?<\/section>/)?.[0] ?? ''
  expect(section.match(/<li class="game">/g)).toHaveLength(AUTOMATED_GAMES.length)
  for (const game of AUTOMATED_GAMES) expect(section).toContain(`>${game.name}</h3>`)
  expect(section).toContain(`href="${LINKS.discord}"`)
  // As capturas da automação ficam só aqui, não repetidas em Recursos.
  const features = html.match(/<section id="recursos"[\s\S]*?<\/section>/)?.[0] ?? ''
  for (const shot of AUTOMATED_GAMES.flatMap((g) => g.shots)) {
    expect(section).toContain(`/images/${shot.name}.png`)
    expect(features).not.toContain(`/images/${shot.name}.png`)
  }
})
