import { useEffect, useRef, useState } from 'react'
import { dict, type Lang } from '../i18n'
import { analytics } from '../privacy/analytics'
import { LINKS } from '../config'
import { alternatePath, hrefFor, pagePath } from '../seo/pages'
import { Emblem, Wordmark } from './Emblem'

// Ícones de marca (Simple Icons, CC0), embutidos para não depender de CDN.
const GITHUB_PATH =
  'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'
const DISCORD_PATH =
  'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z'

const ANCHORS = [
  ['recursos', 'features'],
  ['jogos', 'games'],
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
  // Menu recolhível no celular. No desktop o CSS mostra a navegação sempre e esconde o botão.
  const [open, setOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointer = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [open])
  return (
    <header className="site-header" ref={headerRef}>
      <div className="wrap site-header__inner">
        <a className="brand" href={hrefFor(home)}>
          <Emblem size={30} />
          <Wordmark height={17} alt="Tavern" />
        </a>
        <nav id="site-nav" className={open ? 'site-nav is-open' : 'site-nav'} aria-label={t.menu}>
          {ANCHORS.map(([id, key]) => (
            <a key={id} href={`${anchorBase}#${id}`} onClick={() => setOpen(false)}>
              {t[key]}
            </a>
          ))}
        </nav>
        <div className="site-header__icons">
          <a
            className="icon-link"
            href={LINKS.github}
            aria-label={t.github}
            title={t.github}
            onClick={() => analytics.track('github_clicked', { location: 'cabecalho' })}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path fill="currentColor" d={GITHUB_PATH} />
            </svg>
          </a>
          <a
            className="icon-link"
            href={LINKS.discord}
            aria-label={t.discord}
            title={t.discord}
            onClick={() => analytics.track('discord_clicked', { location: 'cabecalho' })}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
              <path fill="currentColor" d={DISCORD_PATH} />
            </svg>
          </a>
        </div>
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
        <button
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="site-nav"
          aria-label={open ? t.closeMenu : t.openMenu}
          onClick={() => setOpen((v) => !v)}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>
    </header>
  )
}
