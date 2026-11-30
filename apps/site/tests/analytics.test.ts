import { expect, test, vi } from 'vitest'
import { createAnalytics, type PostHogLike } from '../src/privacy/analytics'

function fakePostHog() {
  return {
    init: vi.fn(),
    capture: vi.fn(),
    opt_out_capturing: vi.fn(),
  } satisfies PostHogLike & { opt_out_capturing: unknown }
}

test('nada é carregado nem enviado antes de enable', async () => {
  const load = vi.fn()
  const a = createAnalytics({ key: 'k', host: 'h', load })
  a.track('discord_clicked', { location: 'hero' })
  a.pageview('pt')
  expect(load).not.toHaveBeenCalled()
})

test('enable inicia com a configuração mínima e envia', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  await a.enable()
  expect(ph.init).toHaveBeenCalledWith(
    'k',
    expect.objectContaining({
      api_host: 'h',
      debug: false,
      persistence: 'memory',
      autocapture: false,
      disable_session_recording: true,
      capture_pageview: false,
      person_profiles: 'identified_only',
    }),
  )
  a.track('support_clicked', { platform: 'kofi' })
  expect(ph.capture).toHaveBeenCalledWith('support_clicked', { platform: 'kofi' }, { send_instantly: true })
})

// Os links do site abrem na mesma aba: sem envio imediato, a compactação assíncrona do SDK ainda está rodando
// quando a página descarrega e o clique se perde (visto em teste real com language_switched).
test('cliques saem na hora, antes de a página trocar', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  await a.enable()
  a.track('github_clicked', { location: 'hero' })
  expect(ph.capture).toHaveBeenLastCalledWith('github_clicked', { location: 'hero' }, { send_instantly: true })
})

test('configuração desliga tudo que é automático (menos a saída da página), sem pesquisas nem flags', async () => {
  const ph = fakePostHog()
  await createAnalytics({ key: 'k', host: 'h', load: async () => ph }).enable()
  expect(ph.init).toHaveBeenCalledWith(
    'k',
    expect.objectContaining({
      capture_pageleave: true,
      disable_scroll_properties: false,
      autocapture: false,
      rageclick: false,
      disable_surveys: true,
      advanced_disable_flags: true,
      advanced_disable_feature_flags: true,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_performance: false,
      disable_external_dependency_loading: true,
      request_batching: false,
      property_denylist: ['$timezone', '$timezone_offset'],
    }),
  )
})

test('pageview manual leva só o idioma', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  await a.enable()
  a.pageview('en')
  expect(ph.capture).toHaveBeenCalledWith('$pageview', { lang: 'en' })
})

// Decisão: opt_out_capturing() grava a recusa no localStorage (ou em cookie) do navegador, o que o aviso de
// privacidade proíbe. disable() para os envios por uma trava própria (e before_send), sem chamar opt_out_capturing.
test('disable para os envios', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  expect(a.active()).toBe(false)
  await a.enable()
  expect(a.active()).toBe(true)
  a.disable()
  expect(a.active()).toBe(false)
  a.track('github_clicked', { location: 'rodape' })
  a.pageview('pt')
  expect(ph.capture).not.toHaveBeenCalled()
  expect(ph.opt_out_capturing).not.toHaveBeenCalled()
  // O before_send do SDK também descarta qualquer evento que ele mesmo tente enviar depois da revogação.
  const beforeSend = ph.init.mock.calls[0]![1].before_send as (e: unknown) => unknown
  expect(beforeSend({ event: 'x' })).toBeNull()
})

test('permitir de novo na mesma visita volta a enviar sem reiniciar o SDK', async () => {
  const ph = fakePostHog()
  const load = vi.fn(async () => ph)
  const a = createAnalytics({ key: 'k', host: 'h', load })
  await a.enable()
  a.disable()
  await a.enable()
  a.track('language_switched', { to: 'en' })
  expect(load).toHaveBeenCalledTimes(1)
  expect(ph.init).toHaveBeenCalledTimes(1)
  expect(ph.capture).toHaveBeenCalledWith('language_switched', { to: 'en' }, { send_instantly: true })
  const beforeSend = ph.init.mock.calls[0]![1].before_send as (e: unknown) => unknown
  expect(beforeSend({ event: 'x' })).toEqual({ event: 'x', properties: { $geoip_disable: true } })
})

test('revogar enquanto o SDK ainda carrega não envia nada', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  const pending = a.enable()
  a.disable()
  await pending
  a.track('discord_clicked', { location: 'hero' })
  expect(ph.init).not.toHaveBeenCalled()
  expect(ph.capture).not.toHaveBeenCalled()
})

test('sem chave, enable não carrega nada', async () => {
  const load = vi.fn()
  await createAnalytics({ load }).enable()
  expect(load).not.toHaveBeenCalled()
})

test('falha ao carregar o SDK não quebra o site', async () => {
  const a = createAnalytics({ key: 'k', host: 'h', load: () => Promise.reject(new Error('offline')) })
  await expect(a.enable()).resolves.toBeUndefined()
  expect(() => a.track('discord_clicked', { location: 'hero' })).not.toThrow()
})

test('download_clicked leva só sistema, arquitetura, formato, versão e detecção', async () => {
  const { downloadProps } = await import('../src/privacy/events')
  const asset = { name: 'Tavern-1.3.0-win-x64.exe', url: 'https://x', size: 1, os: 'windows', arch: 'x64', format: 'exe' } as const
  expect(downloadProps(asset, '1.3.0', true)).toEqual({
    os: 'windows',
    arch: 'x64',
    format: 'exe',
    version: '1.3.0',
    detected: true,
  })
})

test('todo evento enviado pede ao PostHog para não geolocalizar pelo IP', async () => {
  const ph = fakePostHog()
  const a = createAnalytics({ key: 'k', host: 'h', load: async () => ph })
  await a.enable()
  const beforeSend = ph.init.mock.calls[0]![1].before_send as (e: unknown) => unknown
  expect(beforeSend({ event: '$pageview', properties: { lang: 'pt' } })).toEqual({
    event: '$pageview',
    properties: { lang: 'pt', $geoip_disable: true },
  })
})
