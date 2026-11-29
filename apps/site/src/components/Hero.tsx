import { LINKS } from '../config'
import { dict, fill, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'
import { release } from '../release/data'
import { DownloadButton, IntelMacLink } from './DownloadButton'
import { Screenshot } from './Screenshot'

export function Hero({ lang }: { lang: Lang }) {
  const t = dict(lang)
  return (
    <section className="hero">
      <div className="wrap hero__head">
        <h1 className="hero__title">{t.hero.title}</h1>
        <div className="hero__side">
          <p className="hero__lede">{t.hero.subtitle}</p>
          <div className="hero__actions">
            <DownloadButton lang={lang} location="hero" />
            <a
              className="btn btn--quiet"
              href={LINKS.discord}
              onClick={() => analytics.track('discord_clicked', { location: 'hero' })}
            >
              {t.community.discord.cta}
            </a>
          </div>
          <p className="hero__meta">
            {release && (
              <a href={release.url} onClick={() => analytics.track('github_clicked', { location: 'hero' })}>
                {fill(t.hero.version, { version: release.version })}
              </a>
            )}
            <a href="#download">{t.download.otherOptions}</a>
            <IntelMacLink lang={lang} />
            <a href={LINKS.github} onClick={() => analytics.track('github_clicked', { location: 'hero' })}>
              {t.hero.github}
            </a>
          </p>
        </div>
      </div>
      <div className="wrap wrap--wide">
        <figure className="hero__shot frame">
          <Screenshot lang={lang} name="contas" alt={t.hero.screenshotAlt} eager />
          <figcaption>{t.hero.demoNote}</figcaption>
        </figure>
      </div>
    </section>
  )
}
