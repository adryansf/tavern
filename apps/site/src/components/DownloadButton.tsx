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
export function DownloadButton({ lang, location }: { lang: Lang; location: 'hero' | 'header' | 'section' }) {
  const t = dict(lang).download
  const [primary, setPrimary] = useState<DownloadAsset | null>(null)

  useEffect(() => {
    if (!release) return
    let alive = true
    readPlatform()
      .then((platform) => {
        if (alive) setPrimary(pickPrimary(release!.assets, platform))
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (!primary) {
    return (
      <a className="btn btn--primary" href={release ? '#download' : LINKS.releasesLatest} data-location={location}>
        {t.download}
      </a>
    )
  }

  const hint = primary.os === 'macos' ? (primary.arch === 'arm64' ? t.labels.appleSilicon : t.labels.intel) : null
  return (
    <span className="dl-primary">
      <a
        className="btn btn--primary"
        href={primary.url}
        data-location={location}
        onClick={() => analytics.track('download_clicked', downloadProps(primary, release!.version, true))}
      >
        {fill(t.downloadFor, { os: OS_NAME[primary.os] })}
        {hint && <small className="dl-primary__hint">{hint}</small>}
      </a>
      <a className="dl-primary__other" href="#download">
        {t.otherOptions}
      </a>
    </span>
  )
}
