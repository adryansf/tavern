import { dict, type Lang } from '../i18n'
import { hrefFor, pagePath } from '../seo/pages'

export function Privacy({ lang }: { lang: Lang }) {
  const t = dict(lang).privacy
  return (
    <section className="section section--band" aria-labelledby="privacy-title">
      <div className="wrap">
        <h2 id="privacy-title" className="section__title">
          {t.title}
        </h2>
        <ul className="pillars">
          {[t.vault, t.local, t.telemetry].map((item) => (
            <li key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
        <p className="section__more">
          <a href={hrefFor(pagePath('privacyApp', lang))}>{t.appPrivacyLink}</a>
        </p>
      </div>
    </section>
  )
}
