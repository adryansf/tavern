import { useRouter } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { dict, htmlLang, langFromPath } from '../i18n'
import { analytics } from '../privacy/analytics'
import {
  browserStorage,
  consentState,
  gpcEnabled,
  onOpenConsent,
  readConsent,
  saveConsent,
  type ConsentChoice,
} from '../privacy/consent'
import { hrefFor, pagePath } from '../seo/pages'
import { CloseIcon } from './CloseIcon'

/**
 * Aviso de consentimento das estatísticas (docs/PRIVACY_SITE.md). Decide tudo no cliente, num efeito: no HTML
 * pré-renderizado não sai nada. Sem chave no build ('off') ou com GPC ('denied') nunca aparece. Não bloqueia a
 * página: é uma região fixa no rodapé da tela, sem fundo escurecido.
 *
 * Também envia o `$pageview` (com o idioma) quando as estatísticas ligam e a cada navegação no cliente.
 */
export function ConsentBanner() {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [path, setPath] = useState(() => router.state.location.pathname)
  const regionRef = useRef<HTMLElement>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const lastPageview = useRef<string | null>(null)

  const sendPageview = (pathname: string) => {
    // Só conta como enviado se as estatísticas já estão ligadas (o SDK pode ainda estar carregando).
    if (!analytics.active() || lastPageview.current === pathname) return
    lastPageview.current = pathname
    analytics.pageview(langFromPath(pathname))
  }

  const enable = () => {
    void analytics.enable().then(() => sendPageview(router.state.location.pathname))
  }

  // Estado inicial e reabertura pelo rodapé.
  useEffect(() => {
    const state = () =>
      consentState(readConsent(browserStorage()), {
        now: new Date(),
        gpc: gpcEnabled(),
        configured: analytics.configured,
      })
    const initial = state()
    if (initial === 'ask') setOpen(true)
    else if (initial === 'granted') enable()

    return onOpenConsent(() => {
      const current = state()
      if (current === 'off' || gpcEnabled()) return // sem estatísticas, ou GPC: nada a escolher
      returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setOpen(true)
    })
  }, [])

  // Pageview a cada navegação no cliente (as páginas costumam ser carregamentos completos).
  useEffect(
    () =>
      router.subscribe('onResolved', ({ toLocation }) => {
        setPath(toLocation.pathname)
        sendPageview(toLocation.pathname)
      }),
    [router],
  )

  // Ao reabrir pelo rodapé, o foco vai para o aviso.
  useEffect(() => {
    if (open && returnFocus.current) regionRef.current?.focus()
  }, [open])

  if (!open) return null

  const lang = langFromPath(path)
  const t = dict(lang).consent

  // Depois de fechar, o foco não cai no <body>: volta para quem abriu o aviso ou, na primeira visita, vai para o
  // botão "Preferências de privacidade" do rodapé (logo antes do aviso na ordem do documento, e onde se muda a escolha).
  const close = () => {
    const target =
      returnFocus.current ?? document.querySelector<HTMLElement>('[data-consent-opener]')
    const hadFocus = regionRef.current?.contains(document.activeElement) ?? false
    setOpen(false)
    if (returnFocus.current || hadFocus) target?.focus({ preventScroll: true })
    returnFocus.current = null
  }

  const choose = (choice: ConsentChoice) => {
    saveConsent(browserStorage(), choice, new Date())
    if (choice === 'granted') enable()
    else {
      analytics.disable()
      lastPageview.current = null
    }
    close()
  }

  return (
    <section
      ref={regionRef}
      className="consent"
      role="region"
      aria-label={t.title}
      lang={htmlLang(lang)}
      tabIndex={-1}
    >
      <div className="consent__text">
        <h2 className="consent__title">{t.title}</h2>
        <p>
          {t.body} <a href={hrefFor(pagePath('privacy', lang))}>{t.privacyLink}</a>
        </p>
      </div>
      <div className="consent__actions">
        <button type="button" className="consent__choice" onClick={() => choose('denied')}>
          {t.decline}
        </button>
        <button type="button" className="consent__choice" onClick={() => choose('granted')}>
          {t.accept}
        </button>
      </div>
      {/* Fechar sem escolher = "Agora não" só nesta página: nada é gravado e o aviso volta na próxima. */}
      <button type="button" className="consent__close" onClick={close} aria-label={t.close}>
        <CloseIcon />
      </button>
    </section>
  )
}
