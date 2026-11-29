import { renderToString } from 'react-dom/server'
import { beforeEach, expect, test, vi } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { toReleaseInfo, type ReleaseInfo } from '../src/release/classify.ts'
import { LINKS } from '../src/config.ts'
import { Download } from '../src/components/Download.tsx'
import { DownloadButton } from '../src/components/DownloadButton.tsx'

const state = vi.hoisted(() => ({ release: null as ReleaseInfo | null }))
vi.mock('../src/release/data.ts', () => ({
  get release() {
    return state.release
  },
}))

beforeEach(() => {
  state.release = toReleaseInfo(fixture)
})

const esc = (s: string) => s.replace(/&/g, '&amp;')

test('HTML pré-renderizado não escolhe sistema', () => {
  const html = renderToString(<DownloadButton lang="pt" location="hero" />)
  expect(html).toContain('href="#download"')
  expect(html).not.toMatch(/\.exe|\.dmg|\.AppImage/)
})

test('lista todos os instaladores da release, cada um com link direto', () => {
  const html = renderToString(<Download lang="en" />)
  for (const a of state.release!.assets) expect(html).toContain(`href="${esc(a.url)}"`)
  expect(html).toContain('0.1.1')
})

test('abas acessíveis, todos os painéis no HTML, só o Windows visível', () => {
  const html = renderToString(<Download lang="pt" />)
  expect(html.match(/role="tab"/g)).toHaveLength(3)
  expect(html.match(/role="tabpanel"/g)).toHaveLength(3)
  expect(html.match(/<div[^>]*role="tabpanel"[^>]*hidden/g)).toHaveLength(2)
  expect(html).toContain('aria-selected="true"')
  expect(html).toMatch(/\d+\.\d MB/)
  expect(html).toContain('O Windows avisou?')
  expect(html).toContain('O macOS avisou?')
  expect(html).toContain('Mais informações')
})

test('aba de um sistema sem nenhum asset mostra o link de releases', () => {
  const r = toReleaseInfo(fixture)
  state.release = { ...r, assets: r.assets.filter((a) => a.os !== 'linux') }
  const html = renderToString(<Download lang="en" />)
  expect(html).toContain('No files for this system in this release.')
  expect(html).toContain(LINKS.releasesLatest)
})

test('sem release: só releases/latest, sem versão nem instalador', () => {
  state.release = null
  const html = renderToString(<Download lang="pt" />)
  expect(html).toContain(`href="${LINKS.releasesLatest}"`)
  expect(html).not.toContain('0.1.1')
  expect(html).not.toMatch(/\.exe|\.dmg|\.AppImage|role="tab"/)
  expect(html).toContain('Windows 10 ou superior')
})
