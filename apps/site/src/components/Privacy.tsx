import { dict, type Lang } from '../i18n'
import { hrefFor, pagePath } from '../seo/pages'

export function Privacy({ lang }: { lang: Lang }) {
  const t = dict(lang).privacy
  return (
    <section className="section" aria-labelledby="privacy-title">
      <div className="wrap ledger">
        <div className="ledger__head">
          <h2 id="privacy-title" className="section__title">
            {t.title}
          </h2>
          <p>
            <a href={hrefFor(pagePath('privacyApp', lang))}>{t.appPrivacyLink}</a>
          </p>
        </div>
        <ul className="ledger__rows">
          {[t.vault, t.local, t.telemetry].map((item) => (
            <li key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
