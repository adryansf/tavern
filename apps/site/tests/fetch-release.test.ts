import { expect, test } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { fetchLatestRelease } from '../src/release/fetch.ts'

const fakeFetch = (status: number, calls: { url: string; headers: Record<string, string> }[] = []) =>
  (async (url: string, init?: { headers?: Record<string, string> }) => {
    calls.push({ url, headers: init?.headers ?? {} })
    return { status, ok: status === 200, json: async () => fixture }
  }) as unknown as typeof fetch

test('fetchLatestRelease devolve a release em 200', async () => {
  const info = await fetchLatestRelease(fakeFetch(200))
  expect(info?.version).toBe('0.1.1')
})

test('fetchLatestRelease devolve null em 500, 403 e erro de rede', async () => {
  for (const f of [fakeFetch(500), fakeFetch(403), (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch])
    expect(await fetchLatestRelease(f)).toBeNull()
})

test('fetchLatestRelease devolve null com JSON inválido', async () => {
  const f = (async () => ({ status: 200, ok: true, json: async () => ({}) })) as unknown as typeof fetch
  expect(await fetchLatestRelease(f)).toBeNull()
})

test('fetchLatestRelease manda Authorization só com token', async () => {
  const a: { url: string; headers: Record<string, string> }[] = []
  await fetchLatestRelease(fakeFetch(200, a))
  expect(a[0].headers.Authorization).toBeUndefined()
  expect(a[0].url).toBe('https://api.github.com/repos/adryansf/tavern/releases/latest')
  const b: typeof a = []
  await fetchLatestRelease(fakeFetch(200, b), 'tok')
  expect(b[0].headers.Authorization).toBe('Bearer tok')
})

test('fetchLatestRelease usa o apiBase informado', async () => {
  const a: { url: string; headers: Record<string, string> }[] = []
  await fetchLatestRelease(fakeFetch(200, a), undefined, 'http://127.0.0.1:9')
  expect(a[0].url).toBe('http://127.0.0.1:9/repos/adryansf/tavern/releases/latest')
})
