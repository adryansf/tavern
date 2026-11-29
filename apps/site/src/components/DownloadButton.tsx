import { useEffect, useState } from 'react'
import { LINKS } from '../config'
import { dict, fill, type Lang } from '../i18n'
import { downloadProps } from '../privacy/events'
import { analytics } from '../privacy/analytics'
import type { DownloadAsset } from '../release/classify'
import { release } from '../release/data'
import { pickPrimary, readPlatform } from '../release/detect'

const OS_NAME = { windows: 'Windows', macos: 'macOS', linux: 'Linux' } as const

/**
 * Botão principal de download. No HTML pré-renderizado (e na primeira renderização do cliente) é um
 * link genérico; depois da hidratação passa a apontar para o instalador do sistema detectado.
 * Em celulares e sistemas desconhecidos nunca vira instalador.
 */
type Detected = { primary: DownloadAsset | null; intel: DownloadAsset | null }

/**
 * Instalador do sistema detectado. `null` enquanto não detectou (SSR e primeira renderização), para a
 * hidratação bater; `primary: null` = detectado, mas sem instalador (celular, sistema desconhecido).
 */
function useDetectedDownload(): Detected | null {
  const [det, setDet] = useState<Detected | null>(null)
  useEffect(() => {
    if (!release) return
    let alive = true
    readPlatform()
      .then((platform) => {
        if (!alive) return
        const primary = pickPrimary(release!.assets, platform)
        // Safari/Mac não revela a arquitetura: oferece o .dmg Intel como atalho.
        const intel =
          primary && platform.os === 'macos' && platform.arch === 'unknown' && primary.arch === 'arm64'
            ? (release!.assets.find((a) => a.os === 'macos' && a.arch === 'x64' && a.format === 'dmg') ?? null)
            : null
        setDet({ primary, intel })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  return det
}

/**
 * Botão principal de download. No HTML pré-renderizado (e na primeira renderização do cliente) é um
 * link genérico; depois da hidratação passa a apontar para o instalador do sistema detectado.
 * Em celulares e sistemas desconhecidos nunca vira instalador.
 */
export function DownloadButton({ lang, location }: { lang: Lang; location: 'hero' | 'header' | 'section' }) {
  const t = dict(lang).download
  const det = useDetectedDownload()
  const primary = det?.primary ?? null
  if (!primary) {
    return (
      <a className="btn btn--primary" href={release ? '#download' : LINKS.releasesLatest} data-location={location}>
        {det ? t.seeDownloads : t.download}
      </a>
    )
  }
  const hint = primary.os === 'macos' ? (primary.arch === 'arm64' ? t.labels.appleSilicon : t.labels.intel) : null
  return (
    <a
      className="btn btn--primary"
      href={primary.url}
      data-location={location}
      onClick={() => analytics.track('download_clicked', downloadProps(primary, release!.version, true))}
    >
      {fill(t.downloadFor, { os: OS_NAME[primary.os] })}
      {hint && <small className="dl-primary__hint">{hint}</small>}
    </a>
  )
}

/** Atalho para o .dmg Intel quando o Mac não revela a arquitetura (o botão principal oferece Apple Silicon). */
export function IntelMacLink({ lang }: { lang: Lang }) {
  const det = useDetectedDownload()
  const intel = det?.intel
  if (!intel) return null
  return (
    <a
      href={intel.url}
      onClick={() => analytics.track('download_clicked', downloadProps(intel, release!.version, false))}
    >
      {dict(lang).download.intelMac}
    </a>
  )
}
