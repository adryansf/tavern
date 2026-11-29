import { dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'
import { alternatePath, hrefFor, pagePath } from '../seo/pages'
import { Emblem, Wordmark } from './Emblem'

const ANCHORS = [
  ['recursos', 'features'],
  ['download', 'download'],
  ['comunidade', 'community'],
  ['apoie', 'support'],
] as const

/** `path` é a rota atual; na home as âncoras ficam relativas à página. */
export function Header({ lang, path = pagePath('home', lang) }: { lang: Lang; path?: string }) {
  const t = dict(lang).nav
  const home = pagePath('home', lang)
  const anchorBase = path === home ? '' : hrefFor(home)
  const other: Lang = lang === 'pt' ? 'en' : 'pt'
  return (
    <header className="site-header">
      <div className="wrap site-header__inner">
        <a className="brand" href={hrefFor(home)}>
          <Emblem size={30} />
          <Wordmark height={17} alt="Tavern" />
        </a>
        <nav className="site-nav" aria-label={t.menu}>
          {ANCHORS.map(([id, key]) => (
            <a key={id} href={`${anchorBase}#${id}`}>
              {t[key]}
            </a>
          ))}
        </nav>
        <a
          className="lang-switch"
          href={hrefFor(alternatePath(path, other))}
          hrefLang={other === 'pt' ? 'pt-BR' : 'en'}
          lang={other === 'pt' ? 'pt-BR' : 'en'}
          aria-label={`${t.languageLabel}: ${other === 'pt' ? t.languagePt : t.languageEn}`}
          onClick={() => analytics.track('language_switched', { to: other })}
        >
          {other === 'pt' ? 'PT' : 'EN'}
        </a>
      </div>
    </header>
  )
}
