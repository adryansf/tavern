import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'
import { Community } from './Community'
import { Features } from './Features'
import { Footer } from './Footer'
import { Header } from './Header'
import { Hero } from './Hero'
import { LanguageBanner } from './LanguageBanner'
import { Privacy } from './Privacy'
import { Support } from './Support'

export function HomePage({ lang }: { lang: Lang }) {
  const t = dict(lang).download
  return (
    <>
      {lang === 'pt' && <LanguageBanner />}
      <Header lang={lang} />
      <main>
        <Hero lang={lang} />
        <Features lang={lang} />
        <Privacy lang={lang} />
        {/* Lugar da seção de download; a Task 6 a substitui pelas abas por sistema. */}
        <section id="download" className="section" aria-labelledby="download-title">
          <div className="wrap">
            <h2 id="download-title" className="section__title">
              {t.title}
            </h2>
            <p className="section__lede">{t.subtitle}</p>
            <ul className="requirements" aria-label={t.requirements.title}>
              <li>{t.requirements.windows}</li>
              <li>{t.requirements.macos}</li>
              <li>{t.requirements.linux}</li>
            </ul>
            <p className="section__more">
              <a className="btn btn--primary" href={LINKS.releasesLatest}>
                {t.fallback}
              </a>
            </p>
          </div>
        </section>
        <Community lang={lang} />
        <Support lang={lang} />
      </main>
      <Footer lang={lang} />
    </>
  )
}
