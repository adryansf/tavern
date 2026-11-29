import { LINKS } from '../config'
import { dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'
import { openConsent } from '../privacy/consent'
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
            <a href={LINKS.github} onClick={() => analytics.track('github_clicked', { location: 'rodape' })}>
              {t.github}
            </a>
            <a href={LINKS.discord} onClick={() => analytics.track('discord_clicked', { location: 'rodape' })}>
              {t.discord}
            </a>
            {/* Só existe com estatísticas configuradas no build (sem chave não há o que escolher). Com GPC ligado o
                botão fica sem efeito: o sinal vale como recusa e o aviso não aparece. */}
            {analytics.configured && (
              <button type="button" className="link-button" data-consent-opener="" onClick={openConsent}>
                {t.preferences}
              </button>
            )}
          </nav>
        </div>
        <p className="site-footer__license">{t.license}</p>
        <p className="site-footer__disclaimer">{t.disclaimer}</p>
      </div>
    </footer>
  )
}
