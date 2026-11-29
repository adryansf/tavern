import { LINKS } from '../config'
import { dict, fill, type Lang } from '../i18n'
import { release } from '../release/data'
import { Emblem } from './Emblem'
import { Screenshot } from './Screenshot'

export function Hero({ lang }: { lang: Lang }) {
  const t = dict(lang)
  return (
    <section className="hero">
      <div className="wrap hero__grid">
        <div className="hero__copy">
          <Emblem size={392} className="hero__crest" />
          <h1 className="hero__title">{t.hero.title}</h1>
          <p className="hero__lede">{t.hero.subtitle}</p>
          <div className="hero__actions">
            {/* A Task 6 troca este link pelo botão do sistema detectado. */}
            <a className="btn btn--primary" href="#download">
              {t.download.download}
            </a>
            <a className="btn btn--quiet" href={LINKS.discord}>
              {t.community.discord.cta}
            </a>
          </div>
          <p className="hero__meta">
            {release && <a href={release.url}>{fill(t.hero.version, { version: release.version })}</a>}
            <a href={LINKS.github}>{t.hero.github}</a>
          </p>
        </div>
        <figure className="hero__shot frame">
          <Screenshot name="contas" alt={t.hero.screenshotAlt} eager />
          <figcaption>{t.hero.demoNote}</figcaption>
        </figure>
      </div>
    </section>
  )
}
