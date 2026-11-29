import { expect, test, vi } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { toReleaseInfo } from '../src/release/classify.ts'
import { detectPlatform, pickPrimary, readPlatform, secondaryFor } from '../src/release/detect.ts'

const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const WIN_PLAIN = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const LINUX_ARM = 'Mozilla/5.0 (X11; Linux aarch64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'

test('detecta sistemas', () => {
  expect(detectPlatform({ userAgent: WIN })).toEqual({ os: 'windows', arch: 'x64' })
  expect(detectPlatform({ userAgent: MAC, maxTouchPoints: 0 }).os).toBe('macos')
  expect(detectPlatform({ userAgent: MAC, maxTouchPoints: 5 }).os).toBe('mobile') // iPad
  expect(detectPlatform({ userAgent: IPHONE }).os).toBe('mobile')
  expect(detectPlatform({ userAgent: ANDROID }).os).toBe('mobile') // contém "Linux", mas é celular
  expect(detectPlatform({ userAgent: LINUX })).toEqual({ os: 'linux', arch: 'x64' })
  expect(detectPlatform({ userAgent: WIN, uaArch: 'arm', uaBitness: '64' }).arch).toBe('arm64')
})

test('arquitetura: dicas de alta entropia e tokens do UA', () => {
  expect(detectPlatform({ userAgent: LINUX_ARM })).toEqual({ os: 'linux', arch: 'arm64' })
  expect(detectPlatform({ userAgent: MAC, uaArch: 'arm', uaBitness: '64' })).toEqual({ os: 'macos', arch: 'arm64' })
  expect(detectPlatform({ userAgent: MAC, uaArch: 'x86', uaBitness: '64' })).toEqual({ os: 'macos', arch: 'x64' })
  // Safari sempre diz "Intel": não dá para inferir a arquitetura do Mac pelo UA
  expect(detectPlatform({ userAgent: MAC }).arch).toBe('unknown')
  // Windows sem dica: o instalador universal cobre as duas, então assume x64
  expect(detectPlatform({ userAgent: WIN_PLAIN })).toEqual({ os: 'windows', arch: 'x64' })
  expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 1.0)' }).os).toBe('unknown')
  expect(detectPlatform({ userAgent: 'curl/8' })).toEqual({ os: 'unknown', arch: 'unknown' })
  expect(detectPlatform({ userAgent: LINUX, uaPlatform: 'Android' }).os).toBe('mobile')
})

test('Linux de 32 bits não tem instalador: botão genérico', () => {
  for (const arch of ['armv7l', 'armv6l', 'i686', 'i386']) {
    expect(detectPlatform({ userAgent: `Mozilla/5.0 (X11; Linux ${arch}) AppleWebKit/537.36 Chrome/131.0` })).toEqual({
      os: 'unknown',
      arch: 'unknown',
    })
  }
})

test('pickPrimary com a release real', () => {
  const a = toReleaseInfo(fixture).assets
  expect(pickPrimary(a, { os: 'windows', arch: 'arm64' })?.name).toBe('Tavern-0.1.1-win.exe')
  expect(pickPrimary(a, { os: 'macos', arch: 'unknown' })?.name).toBe('Tavern-0.1.1-mac-arm64.dmg')
  expect(pickPrimary(a, { os: 'macos', arch: 'x64' })?.name).toBe('Tavern-0.1.1-mac-x64.dmg')
  expect(pickPrimary(a, { os: 'linux', arch: 'arm64' })?.name).toBe('Tavern-0.1.1-linux-arm64.AppImage')
  expect(pickPrimary(a, { os: 'linux', arch: 'unknown' })?.name).toBe('Tavern-0.1.1-linux-x86_64.AppImage')
  expect(pickPrimary(a, { os: 'mobile', arch: 'unknown' })).toBeNull()
  expect(pickPrimary(a, { os: 'unknown', arch: 'unknown' })).toBeNull()
  expect(pickPrimary(a.filter((x) => x.os !== 'linux'), { os: 'linux', arch: 'x64' })).toBeNull()
})

test('pickPrimary sem o instalador universal ou sem a arquitetura', () => {
  const a = toReleaseInfo(fixture).assets
  const noUniversal = a.filter((x) => x.arch !== 'universal')
  expect(pickPrimary(noUniversal, { os: 'windows', arch: 'arm64' })?.name).toBe('Tavern-0.1.1-win-arm64.exe')
  expect(pickPrimary(noUniversal, { os: 'windows', arch: 'x64' })?.name).toBe('Tavern-0.1.1-win-x64.exe')
  // arquitetura conhecida sem instalador dela: nada, em vez de outra arquitetura
  const noArmDmg = a.filter((x) => x.name !== 'Tavern-0.1.1-mac-arm64.dmg')
  expect(pickPrimary(noArmDmg, { os: 'macos', arch: 'arm64' })).toBeNull()
  expect(pickPrimary(noArmDmg, { os: 'macos', arch: 'unknown' })?.name).toBe('Tavern-0.1.1-mac-x64.dmg')
  const onlyX64Exe = a.filter((x) => x.name === 'Tavern-0.1.1-win-x64.exe')
  expect(pickPrimary(onlyX64Exe, { os: 'windows', arch: 'arm64' })).toBeNull()
  expect(pickPrimary(onlyX64Exe, { os: 'windows', arch: 'unknown' })?.name).toBe('Tavern-0.1.1-win-x64.exe')
  const onlyX64Linux = a.filter((x) => x.name === 'Tavern-0.1.1-linux-x86_64.AppImage')
  expect(pickPrimary(onlyX64Linux, { os: 'linux', arch: 'arm64' })).toBeNull()
  // o universal do Windows serve a qualquer arquitetura
  expect(pickPrimary(a, { os: 'windows', arch: 'arm64' })?.arch).toBe('universal')
  expect(pickPrimary([], { os: 'windows', arch: 'x64' })).toBeNull()
})

test('secondaryFor segue a ordem exibida e exclui o principal', () => {
  const a = toReleaseInfo(fixture).assets
  const names = (os: Parameters<typeof pickPrimary>[1]) =>
    secondaryFor(a, pickPrimary(a, os)!).map((x) => x.name)
  expect(names({ os: 'windows', arch: 'x64' })).toEqual([
    'Tavern-0.1.1-win-x64.exe',
    'Tavern-0.1.1-win-arm64.exe',
  ])
  expect(names({ os: 'macos', arch: 'unknown' })).toEqual([
    'Tavern-0.1.1-mac-x64.dmg',
    'Tavern-0.1.1-mac-arm64.zip',
    'Tavern-0.1.1-mac-x64.zip',
  ])
  expect(names({ os: 'linux', arch: 'x64' })).toEqual([
    'Tavern-0.1.1-linux-arm64.AppImage',
    'Tavern-0.1.1-linux-amd64.deb',
    'Tavern-0.1.1-linux-arm64.deb',
    'Tavern-0.1.1-linux-x64.tar.gz',
    'Tavern-0.1.1-linux-arm64.tar.gz',
  ])
})

test('readPlatform sem navigator devolve desconhecido', async () => {
  vi.stubGlobal('navigator', undefined)
  try {
    expect(await readPlatform()).toEqual({ os: 'unknown', arch: 'unknown' })
  } finally {
    vi.unstubAllGlobals()
  }
})
