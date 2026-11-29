import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { dict } from '../i18n'
import { analytics } from '../privacy/analytics'
import { hrefFor, pagePath } from '../seo/pages'
import { CloseIcon } from './CloseIcon'

export const LANG_BANNER_KEY = 'tavern-site:lang-banner'
/** Contêiner fixo no pé da tela (montado em __root) onde a faixa fica junto do aviso de consentimento. */
export const BOTTOM_DOCK_ID = 'bottom-dock'

/**
 * Oferece a versão em inglês na home em português a quem não tem o navegador em português.
 * Só decide no cliente (efeito): no HTML pré-renderizado não sai nada.
 */
export function LanguageBanner() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if ((navigator.language ?? '').toLowerCase().startsWith('pt')) return
    let dismissed = false
    try {
      dismissed = localStorage.getItem(LANG_BANNER_KEY) === 'dismissed'
    } catch {
      // Armazenamento bloqueado: mostra a faixa, só não lembra o fechamento.
    }
    if (!dismissed) setVisible(true)
  }, [])

  if (!visible) return null

  const t = dict('pt').langBanner
  const dismiss = () => {
    setVisible(false)
    try {
      localStorage.setItem(LANG_BANNER_KEY, 'dismissed')
    } catch {
      // Sem armazenamento: fecha só nesta visita.
    }
  }

  const banner = (
    <aside className="lang-banner" aria-label={t.text} lang="en">
      <a
        href={hrefFor(pagePath('home', 'en'))}
        hrefLang="en"
        onClick={() => analytics.track('language_switched', { to: 'en' })}
      >
        {t.action}
      </a>
      <button type="button" onClick={dismiss} aria-label={t.dismiss} lang="pt-BR">
        <CloseIcon />
      </button>
    </aside>
  )
  const dock = document.getElementById(BOTTOM_DOCK_ID)
  return dock ? createPortal(banner, dock) : banner
}
