import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'

export function Support({ lang }: { lang: Lang }) {
  const t = dict(lang).support
  return (
    <section id="apoie" className="section section--band" aria-labelledby="apoie-title">
      <div className="wrap support">
        <div className="support__intro">
          <h2 id="apoie-title" className="section__title">
            {t.title}
          </h2>
          <p>{t.intro}</p>
        </div>
        <ul className="support__ways">
          <li className="way">
            <div>
              <h3>{t.kofi.title}</h3>
              <p>{t.kofi.body}</p>
            </div>
            <div className="way__actions">
              <a
                className="btn btn--quiet"
                href={LINKS.kofi}
                onClick={() => analytics.track('support_clicked', { platform: 'kofi' })}
              >
                {t.kofi.cta}
              </a>
            </div>
          </li>
          <li className="way">
            <div>
              <h3>{t.livepix.title}</h3>
              <p>{t.livepix.body}</p>
            </div>
            <div className="way__actions">
              <a
                className="btn btn--quiet"
                href={LINKS.livepixUnico}
                onClick={() => analytics.track('support_clicked', { platform: 'livepix_unico' })}
              >
                {t.livepix.single}
              </a>
              <a
                className="btn btn--quiet"
                href={LINKS.livepixMensal}
                onClick={() => analytics.track('support_clicked', { platform: 'livepix_mensal' })}
              >
                {t.livepix.monthly}
              </a>
            </div>
          </li>
        </ul>
        <div className="support__perks">
          <h3>{t.perksTitle}</h3>
          <ul>
            {t.perks.map((perk) => (
              <li key={perk}>{perk}</li>
            ))}
          </ul>
          <p className="note">{t.connectDiscord}</p>
        </div>
      </div>
    </section>
  )
}
