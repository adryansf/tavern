import { dict, type Lang } from '../i18n'
import { Screenshot } from './Screenshot'

export function Features({ lang }: { lang: Lang }) {
  const t = dict(lang).features
  return (
    <section id="recursos" className="section" aria-labelledby="recursos-title">
      <div className="wrap">
        <h2 id="recursos-title" className="section__title">
          {t.title}
        </h2>

        <div className="feature">
          <div className="feature__text">
            <h3>{t.accounts.title}</h3>
            <p>{t.accounts.body}</p>
          </div>
          <div className="frame">
            <Screenshot lang={lang} name="navegador" alt={t.accounts.imageAlt} />
          </div>
        </div>

        <div className="feature feature--flip">
          <div className="feature__text">
            <h3>{t.automation.title}</h3>
            <p>{t.automation.body}</p>
          </div>
          <div className="gallery">
            <div className="frame">
              <Screenshot lang={lang} name="mapa" alt={t.automation.mapAlt} />
            </div>
            <div className="frame">
              <Screenshot lang={lang} name="pvp" alt={t.automation.pvpAlt} />
            </div>
            <div className="frame">
              <Screenshot lang={lang} name="mercado" alt={t.automation.marketAlt} />
            </div>
            <div className="frame">
              <Screenshot lang={lang} name="colecao" alt={t.automation.collectionAlt} />
            </div>
          </div>
        </div>

        <div className="feature-pair">
          <div>
            <h3>{t.otherGames.title}</h3>
            <p>{t.otherGames.body}</p>
          </div>
          <div>
            <h3>{t.notifications.title}</h3>
            <p>{t.notifications.body}</p>
          </div>
        </div>
      </div>
    </section>
  )
}
