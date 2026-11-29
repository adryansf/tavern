import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'

export function Community({ lang }: { lang: Lang }) {
  const t = dict(lang).community
  return (
    <section id="comunidade" className="section" aria-labelledby="comunidade-title">
      <div className="wrap">
        <h2 id="comunidade-title" className="section__title">
          {t.title}
        </h2>
        <div className="community">
          <div className="community__lead">
            <h3>{t.discord.title}</h3>
            <p>{t.discord.body}</p>
            <a
              className="btn btn--primary"
              href={LINKS.discord}
              onClick={() => analytics.track('discord_clicked', { location: 'comunidade' })}
            >
              {t.discord.cta}
            </a>
          </div>
          <div className="community__side">
            <h3>{t.github.title}</h3>
            <p>{t.github.body}</p>
            <a
              className="btn btn--quiet"
              href={LINKS.github}
              onClick={() => analytics.track('github_clicked', { location: 'comunidade' })}
            >
              {t.github.cta}
            </a>
          </div>
        </div>
      </div>
    </section>
  )
}
