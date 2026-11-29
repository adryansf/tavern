export type OS = 'windows' | 'macos' | 'linux'
export type Arch = 'x64' | 'arm64' | 'universal'
export type Format = 'exe' | 'dmg' | 'zip' | 'AppImage' | 'deb' | 'tar.gz'

export interface DownloadAsset {
  name: string
  url: string
  size: number
  os: OS
  arch: Arch
  format: Format
}

export interface ReleaseInfo {
  version: string
  tag: string
  url: string
  publishedAt: string
  assets: DownloadAsset[]
}

export interface GitHubRelease {
  tag_name: string
  html_url: string
  published_at: string
  assets: { name: string; size: number; browser_download_url: string }[]
}

const OS_BY_TOKEN: Record<string, OS> = { win: 'windows', mac: 'macos', linux: 'linux' }
const ARCH_BY_TOKEN: Record<string, Arch> = {
  x64: 'x64',
  amd64: 'x64',
  x86_64: 'x64',
  arm64: 'arm64',
}

// Tavern-<versão>-<os>(-<arch>)?.<ext>; a versão pode ter sufixo (ex.: 1.3.0-beta.2).
const ASSET_RE =
  /^Tavern-\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+?)?-(win|mac|linux)(?:-(x64|amd64|x86_64|arm64))?\.(exe|dmg|zip|AppImage|deb|tar\.gz)$/

export function classifyAsset(name: string): Pick<DownloadAsset, 'os' | 'arch' | 'format'> | null {
  const m = ASSET_RE.exec(name)
  if (!m) return null
  return {
    os: OS_BY_TOKEN[m[1]],
    arch: m[2] ? ARCH_BY_TOKEN[m[2]] : 'universal',
    format: m[3] as Format,
  }
}

export function toReleaseInfo(api: GitHubRelease): ReleaseInfo {
  const assets: DownloadAsset[] = []
  for (const a of api.assets) {
    const c = classifyAsset(a.name)
    if (c) assets.push({ name: a.name, url: a.browser_download_url, size: a.size, ...c })
  }
  return {
    version: api.tag_name.replace(/^v/, ''),
    tag: api.tag_name,
    url: api.html_url,
    publishedAt: api.published_at,
    assets,
  }
}
