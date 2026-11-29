import { useEffect, useState } from 'react'
import { dict } from '../i18n'
import { hrefFor, pagePath } from '../seo/pages'

export const LANG_BANNER_KEY = 'tavern-site:lang-banner'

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

  return (
    <aside className="lang-banner" aria-label={t.text} lang="en">
      <a href={hrefFor(pagePath('home', 'en'))} hrefLang="en">
        {t.action}
      </a>
      <button type="button" onClick={dismiss} aria-label={t.dismiss} lang="pt-BR">
        <span aria-hidden="true">×</span>
      </button>
    </aside>
  )
}
