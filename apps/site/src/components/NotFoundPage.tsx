import { dict, htmlLang } from '../i18n'
import { hrefFor, pagePath } from '../seo/pages'
import { Emblem } from './Emblem'

/** `404.html` do GitHub Pages: serve qualquer endereço, então fala os dois idiomas. */
export function NotFoundPage() {
  return (
    <main className="not-found wrap">
      <Emblem size={72} />
      {(['pt', 'en'] as const).map((lang) => {
        const t = dict(lang).notFound
        return (
          <section key={lang} className="not-found__block" lang={htmlLang(lang)}>
            <h1>{t.title}</h1>
            <p>{t.body}</p>
            <a className="btn btn--primary" href={hrefFor(pagePath('home', lang))} hrefLang={htmlLang(lang)}>
              {t.home}
            </a>
          </section>
        )
      })}
    </main>
  )
}
