import type { Arch, DownloadAsset, Format, OS } from './classify.ts'

export interface Platform {
  os: OS | 'mobile' | 'unknown'
  arch: 'x64' | 'arm64' | 'unknown'
}

export interface PlatformEnv {
  userAgent: string
  uaPlatform?: string
  uaArch?: string
  uaBitness?: string
  maxTouchPoints?: number
}

function detectOs(env: PlatformEnv): Platform['os'] {
  const ua = env.userAgent
  const hint = env.uaPlatform ?? ''
  if (/Android|iPhone|iPad|iPod/i.test(ua) || /^(Android|iOS)$/i.test(hint)) return 'mobile'
  // iPadOS 13+ se apresenta como Mac; a diferença é a tela de toque.
  if (/Macintosh|Mac OS X/.test(ua) && (env.maxTouchPoints ?? 0) > 1) return 'mobile'
  if (/Windows/.test(ua) || /^Windows$/i.test(hint)) return 'windows'
  if (/Macintosh|Mac OS X/.test(ua) || /^macOS$/i.test(hint)) return 'macos'
  if (/CrOS/.test(ua)) return 'unknown'
  // Linux de 32 bits (ARM v6/v7, x86): não há instalador, então mostra o botão genérico.
  if (/Linux|X11/.test(ua) && /armv[67]l|armv8l|i[3-6]86/i.test(ua)) return 'unknown'
  if (/Linux|X11/.test(ua) || /^Linux$/i.test(hint)) return 'linux'
  return 'unknown'
}

function detectArch(env: PlatformEnv, os: Platform['os']): Platform['arch'] {
  if (os === 'mobile' || os === 'unknown') return 'unknown'
  const a = (env.uaArch ?? '').toLowerCase()
  const bits = env.uaBitness ?? ''
  if (a === 'arm' && bits !== '32') return 'arm64'
  if (a === 'x86' && bits !== '32') return 'x64'
  // O UA do Safari/Mac sempre diz "Intel", então não serve para inferir a arquitetura.
  if (os === 'macos') return 'unknown'
  if (/aarch64|arm64/i.test(env.userAgent)) return 'arm64'
  if (/Win64|x64|x86_64|amd64/i.test(env.userAgent)) return 'x64'
  // "Windows NT" simples, sem dica: o instalador universal atende x64 e arm64, então x64 é seguro.
  if (os === 'windows') return 'x64'
  return 'unknown'
}

export function detectPlatform(env: PlatformEnv): Platform {
  const os = detectOs(env)
  return { os, arch: detectArch(env, os) }
}

interface UserAgentData {
  platform?: string
  getHighEntropyValues?: (hints: string[]) => Promise<{ architecture?: string; bitness?: string }>
}

/** Só no cliente: lê `navigator` e, se houver, as dicas de alta entropia. */
export async function readPlatform(): Promise<Platform> {
  if (typeof navigator === 'undefined') return { os: 'unknown', arch: 'unknown' }
  const uaData = (navigator as Navigator & { userAgentData?: UserAgentData }).userAgentData
  let uaArch: string | undefined
  let uaBitness: string | undefined
  try {
    const high = await uaData?.getHighEntropyValues?.(['architecture', 'bitness'])
    uaArch = high?.architecture
    uaBitness = high?.bitness
  } catch {
    // sem dicas: cai para o user agent
  }
  return detectPlatform({
    userAgent: navigator.userAgent ?? '',
    uaPlatform: uaData?.platform,
    uaArch,
    uaBitness,
    maxTouchPoints: navigator.maxTouchPoints,
  })
}

const find = (assets: DownloadAsset[], os: OS, arch: Arch, format?: Format) =>
  assets.find((a) => a.os === os && a.arch === arch && (!format || a.format === format))

/**
 * Com arquitetura conhecida, nunca devolve instalador de outra arquitetura (o universal do Windows
 * serve às duas). Com arquitetura desconhecida, usa os padrões: Windows universal/qualquer .exe,
 * macOS arm64 e Linux x64.
 */
export function pickPrimary(assets: DownloadAsset[], p: Platform): DownloadAsset | null {
  const known = p.arch !== 'unknown'
  switch (p.os) {
    case 'windows':
      return (
        find(assets, 'windows', 'universal', 'exe') ??
        (known
          ? find(assets, 'windows', p.arch as Arch, 'exe')
          : assets.find((a) => a.os === 'windows' && a.format === 'exe')) ??
        null
      )
    case 'macos':
      if (known) return find(assets, 'macos', p.arch as Arch, 'dmg') ?? null
      return find(assets, 'macos', 'arm64', 'dmg') ?? assets.find((a) => a.os === 'macos' && a.format === 'dmg') ?? null
    case 'linux':
      return find(assets, 'linux', known ? (p.arch as Arch) : 'x64', 'AppImage') ?? null
    default:
      return null
  }
}

const ORDER: Record<OS, [Arch, Format][]> = {
  windows: [['universal', 'exe'], ['x64', 'exe'], ['arm64', 'exe']],
  macos: [['arm64', 'dmg'], ['x64', 'dmg'], ['arm64', 'zip'], ['x64', 'zip']],
  linux: [
    ['x64', 'AppImage'], ['arm64', 'AppImage'],
    ['x64', 'deb'], ['arm64', 'deb'],
    ['x64', 'tar.gz'], ['arm64', 'tar.gz'],
  ],
}

export function secondaryFor(assets: DownloadAsset[], primary: DownloadAsset): DownloadAsset[] {
  const rank = (a: DownloadAsset) => {
    const i = ORDER[a.os].findIndex(([arch, fmt]) => arch === a.arch && fmt === a.format)
    return i === -1 ? ORDER[a.os].length : i
  }
  return assets
    .filter((a) => a.os === primary.os && a.name !== primary.name)
    .sort((x, y) => rank(x) - rank(y))
}
