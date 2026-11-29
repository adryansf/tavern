import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { LINKS } from '../config'
import { dict, fill, type Dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'
import { downloadProps } from '../privacy/events'
import type { DownloadAsset, OS } from '../release/classify'
import { release } from '../release/data'
import { readPlatform, secondaryFor } from '../release/detect'

const OSES: OS[] = ['windows', 'macos', 'linux']

function optionLabel(a: DownloadAsset, l: Dict['download']['labels']): string {
  const arch = a.arch === 'arm64' ? l.arm64 : l.x64
  if (a.os === 'windows') {
    return a.arch === 'universal'
      ? `${l.installer} ${l.universal.toLowerCase()} (${l.x64} + ${l.arm64})`
      : `${l.installer} ${arch}`
  }
  if (a.os === 'macos') return `${a.arch === 'arm64' ? l.appleSilicon : l.intel} (.${a.format})`
  const fmt = a.format === 'AppImage' ? l.appImage : a.format === 'deb' ? l.deb : l.tarGz
  return `${fmt} ${arch}`
}

const megabytes = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`

export function Download({ lang }: { lang: Lang }) {
  const t = dict(lang).download
  const [tab, setTab] = useState<OS>('windows')
  const [mobile, setMobile] = useState(false)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  useEffect(() => {
    let alive = true
    readPlatform()
      .then((p) => {
        if (!alive) return
        if (p.os === 'mobile') setMobile(true)
        else if (p.os !== 'unknown') setTab(p.os)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const onKeyDown = (e: KeyboardEvent) => {
    const i = OSES.indexOf(tab)
    let next = i
    if (e.key === 'ArrowRight') next = (i + 1) % OSES.length
    else if (e.key === 'ArrowLeft') next = (i + OSES.length - 1) % OSES.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = OSES.length - 1
    else return
    e.preventDefault()
    setTab(OSES[next])
    tabRefs.current[OSES[next]]?.focus()
  }

  return (
    <section id="download" className="section" aria-labelledby="download-title">
      <div className="wrap dl-layout">
        <div className="dl-main">
          <h2 id="download-title" className="section__title">
            {t.title}
          </h2>
          <p className="section__lede">{t.subtitle}</p>
          {mobile && <p className="note">{t.mobileNote}</p>}

          {release ? (
            <div className="dl">
              <div className="dl__tabs" role="tablist" aria-label={t.title} onKeyDown={onKeyDown}>
                {OSES.map((os) => (
                  <button
                    key={os}
                    ref={(el) => {
                      tabRefs.current[os] = el
                    }}
                    type="button"
                    role="tab"
                    id={`dl-tab-${os}`}
                    aria-selected={tab === os}
                    aria-controls={`dl-panel-${os}`}
                    tabIndex={tab === os ? 0 : -1}
                    className="dl__tab"
                    onClick={() => setTab(os)}
                  >
                    {t.tabs[os]}
                  </button>
                ))}
              </div>
              {OSES.map((os) => {
                const assets = release!.assets.filter((a) => a.os === os)
                // secondaryFor com um "principal" inexistente devolve todos os assets do sistema, já ordenados
                // do instalador preferido para o menos comum.
                const list = assets.length ? secondaryFor(assets, { ...assets[0], name: '' }) : []
                return (
                  <div
                    key={os}
                    role="tabpanel"
                    id={`dl-panel-${os}`}
                    aria-labelledby={`dl-tab-${os}`}
                    hidden={tab !== os}
                    className="dl__panel"
                  >
                    {list.length === 0 ? (
                      <p className="note">
                        {t.tabEmpty} <a href={LINKS.releasesLatest}>{t.fallback}</a>
                      </p>
                    ) : (
                      <ul className="dl__list">
                        {list.map((a, i) => (
                          <li key={a.name} className="dl__row">
                            <a
                              className={i === 0 ? 'btn btn--primary' : 'btn btn--quiet'}
                              href={a.url}
                              onClick={() =>
                                analytics.track('download_clicked', downloadProps(a, release!.version, false))
                              }
                            >
                              {optionLabel(a, t.labels)}
                            </a>
                            <span className="dl__size">{fill(t.size, { size: megabytes(a.size) })}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )
              })}
              <p className="dl__version">
                {fill(dict(lang).hero.version, { version: release.version })} ·{' '}
                <a href={LINKS.releasesLatest}>{t.fallback}</a>
              </p>
            </div>
          ) : (
            <p className="section__more">
              <a className="btn btn--primary" href={LINKS.releasesLatest}>
                {t.fallback}
              </a>
            </p>
          )}
        </div>

        <div className="dl-aside">
          <ul className="requirements" aria-label={t.requirements.title}>
            <li>{t.requirements.windows}</li>
            <li>{t.requirements.macos}</li>
            <li>{t.requirements.linux}</li>
          </ul>

          <div className="dl__warnings">
            <div className="dl__warn">
              <h3>{t.warning.windowsTitle}</h3>
              <p>{t.warning.windowsBody}</p>
              <p>{t.warning.windowsSteps}</p>
            </div>
            <div className="dl__warn">
              <h3>{t.warning.macosTitle}</h3>
              <p>{t.warning.macosBody}</p>
              <p>{t.warning.macosSteps}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
