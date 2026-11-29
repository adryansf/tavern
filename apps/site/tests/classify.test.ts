import { expect, test } from 'vitest'
import fixture from './fixtures/release-v0.1.1.json'
import { classifyAsset, toReleaseInfo } from '../src/release/classify.ts'

test.each([
  ['Tavern-0.1.1-win.exe', { os: 'windows', arch: 'universal', format: 'exe' }],
  ['Tavern-0.1.1-win-arm64.exe', { os: 'windows', arch: 'arm64', format: 'exe' }],
  ['Tavern-0.1.1-mac-x64.dmg', { os: 'macos', arch: 'x64', format: 'dmg' }],
  ['Tavern-0.1.1-mac-arm64.zip', { os: 'macos', arch: 'arm64', format: 'zip' }],
  ['Tavern-0.1.1-linux-x86_64.AppImage', { os: 'linux', arch: 'x64', format: 'AppImage' }],
  ['Tavern-0.1.1-linux-amd64.deb', { os: 'linux', arch: 'x64', format: 'deb' }],
  ['Tavern-0.1.1-linux-arm64.tar.gz', { os: 'linux', arch: 'arm64', format: 'tar.gz' }],
  ['Tavern-1.3.0-beta.2-win-x64.exe', { os: 'windows', arch: 'x64', format: 'exe' }],
  ['Tavern-1.0.0-rc-1-mac-arm64.dmg', { os: 'macos', arch: 'arm64', format: 'dmg' }],
  ['Tavern-1.0.0-win-x64.exe', { os: 'windows', arch: 'x64', format: 'exe' }],
])('classifyAsset(%s)', (name, expected) => expect(classifyAsset(name)).toEqual(expected))

test.each(['Tavern-0.1.1-win.exe.blockmap', 'latest-mac.yml', 'latest.yml', 'README.txt', 'latest-linux-arm64.yml', 'Tavern-0.1.1-linux-arm64.AppImage.blockmap'])(
  'ignora %s',
  (name) => expect(classifyAsset(name)).toBeNull(),
)

test('toReleaseInfo com a release real', () => {
  const info = toReleaseInfo(fixture)
  expect(info.version).toBe('0.1.1')
  expect(info.tag).toBe('v0.1.1')
  expect(info.assets).toHaveLength(13) // 24 assets: 13 instaladores, 7 .blockmap, 4 .yml
  expect(info.assets.every((a) => a.url.startsWith('https://'))).toBe(true)
})
