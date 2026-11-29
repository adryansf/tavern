import { mkdirSync, writeFileSync } from 'node:fs'
import { fetchLatestRelease } from '../src/release/fetch.ts'

const info = await fetchLatestRelease(
  fetch,
  process.env.GITHUB_TOKEN || undefined,
  process.env.GITHUB_API || undefined,
)
const dir = new URL('../src/generated/', import.meta.url)
mkdirSync(dir, { recursive: true })
writeFileSync(new URL('release.json', dir), JSON.stringify(info, null, 2) + '\n')
console.log(
  info
    ? `[release] src/generated/release.json: ${info.tag} (${info.assets.length} instaladores)`
    : '[release] src/generated/release.json: null (sem dados da release)',
)
