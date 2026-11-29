import { renderToString } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { toReleaseInfo, type ReleaseInfo } from '../src/release/classify.ts'
import { LINKS } from '../src/config.ts'
import { HomePage } from '../src/components/HomePage.tsx'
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
  for (const id of ['recursos', 'download', 'comunidade', 'apoie']) expect(html).toContain(`id="${id}"`)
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
  const shots = imgs.filter((tag) => tag.includes('/images/'))
  expect(shots).toHaveLength(6)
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
