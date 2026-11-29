import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'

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
        <div className="support__ways">
          <div className="panel">
            <h3>{t.kofi.title}</h3>
            <p>{t.kofi.body}</p>
            <a className="btn btn--quiet" href={LINKS.kofi}>
              {t.kofi.cta}
            </a>
          </div>
          <div className="panel">
            <h3>{t.livepix.title}</h3>
            <p>{t.livepix.body}</p>
            <div className="panel__actions">
              <a className="btn btn--quiet" href={LINKS.livepixUnico}>
                {t.livepix.single}
              </a>
              <a className="btn btn--quiet" href={LINKS.livepixMensal}>
                {t.livepix.monthly}
              </a>
            </div>
          </div>
        </div>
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
