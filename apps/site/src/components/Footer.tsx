import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'
import { hrefFor, pagePath } from '../seo/pages'
import { Emblem } from './Emblem'

export function Footer({ lang }: { lang: Lang }) {
  const t = dict(lang).footer
  return (
    <footer className="site-footer">
      <div className="wrap site-footer__inner">
        <div className="site-footer__top">
          <Emblem size={26} />
          <nav className="site-footer__links" aria-label="Tavern">
            <a href={hrefFor(pagePath('privacy', lang))}>{t.privacy}</a>
            <a href={hrefFor(pagePath('terms', lang))}>{t.terms}</a>
            <a href={LINKS.github}>{t.github}</a>
            <a href={LINKS.discord}>{t.discord}</a>
            {/* A Task 8 liga este botão a openConsent(). */}
            <button type="button" className="link-button">
              {t.preferences}
            </button>
          </nav>
        </div>
        <p className="site-footer__license">{t.license}</p>
        <p className="site-footer__disclaimer">{t.disclaimer}</p>
      </div>
    </footer>
  )
}
