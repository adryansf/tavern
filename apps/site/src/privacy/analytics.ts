import type { PostHogConfig } from 'posthog-js/dist/module.slim'
import type { Lang } from '../i18n'

/** Eventos do site: nomes e propriedades fixos (docs/PRIVACY_SITE.md, tabela de eventos). */
export type SiteEvent = 'download_clicked' | 'discord_clicked' | 'github_clicked' | 'support_clicked' | 'language_switched'

/** A parte do SDK do PostHog que o site usa. */
export interface PostHogLike {
  init(token: string, config: Partial<PostHogConfig>): unknown
  capture(event: string, properties?: Record<string, unknown>, options?: { send_instantly?: boolean }): unknown
}

export interface Analytics {
  /** Há chave e host no build? Sem eles não há banner nem envio. */
  readonly configured: boolean
  /** Permitido e com o SDK pronto: `track`/`pageview` enviam. */
  active(): boolean
  enable(): Promise<void>
  disable(): void
  track(event: SiteEvent, props: Record<string, string | boolean>): void
  pageview(lang: Lang): void
}

/**
 * Configuração mínima: nada gravado no navegador (`persistence: 'memory'`), sem perfis, sem nada automático além da
 * saída da página (cliques, pageview, heatmaps, dead clicks, erros, web vitals, gravação ficam desligados), sem
 * pesquisas, flags, configuração remota nem scripts extras. O único destino é `api_host`.
 *
 * `$pageleave` (com o tempo na página e a rolagem máxima) é o que permite ao painel Web Analytics do PostHog calcular
 * duração e rejeição. Ele vem do núcleo do SDK, sem script extra, e passa pelo mesmo `before_send` (só sai com
 * permissão). Está na tabela de eventos de docs/PRIVACY_SITE.md.
 *
 * Sem fila de envio (`request_batching: false`): cada evento sai na hora, então nada capturado antes de revogar fica
 * esperando para sair depois. Fuso horário (`$timezone`, `$timezone_offset`) não é enviado: é sinal de localização.
 *
 * Revogar não usa `opt_out_capturing()`: ele grava a recusa no localStorage (ou num cookie), o que o aviso do site
 * proíbe. Em vez disso, `before_send` descarta todo evento enquanto `isOn()` for falso.
 */
export function posthogConfig(host: string, isOn: () => boolean): Partial<PostHogConfig> {
  return {
    api_host: host,
    debug: false,
    persistence: 'memory',
    person_profiles: 'identified_only',
    autocapture: false,
    rageclick: false,
    capture_pageview: false,
    capture_pageleave: true,
    disable_scroll_properties: false,
    capture_heatmaps: false,
    capture_dead_clicks: false,
    capture_exceptions: false,
    capture_performance: false,
    disable_session_recording: true,
    disable_surveys: true,
    disable_surveys_automatic_display: true,
    disable_product_tours: true,
    disable_conversations: true,
    disable_web_experiments: true,
    advanced_disable_flags: true,
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    advanced_disable_toolbar_metrics: true,
    disable_external_dependency_loading: true,
    request_batching: false,
    property_denylist: ['$timezone', '$timezone_offset'],
    opt_in_site_apps: false,
    internal_or_test_user_hostname: null,
    // Igual ao app: cada evento pede ao PostHog para não geolocalizar pelo IP (o projeto também descarta o IP).
    before_send: (event) => {
      if (!isOn() || !event) return null
      event.properties = { ...event.properties, $geoip_disable: true }
      return event
    },
  }
}

// Pacote "slim" do posthog-js: o núcleo sem extensões (sem toolbar, gravação, pesquisas, heatmaps…). A toolbar do
// pacote completo pode gravar `_postHogToolbarParams` no localStorage quando a URL traz `#__posthog=…`.
const loadPostHog = (): Promise<PostHogLike> => import('posthog-js/dist/module.slim').then((m) => m.default)

export function createAnalytics(opts: { key?: string; host?: string; load?: () => Promise<PostHogLike> }): Analytics {
  const { key, host, load = loadPostHog } = opts
  const configured = Boolean(key && host)
  // `wanted`: a pessoa permitiu (e não revogou). `client`: SDK carregado e iniciado.
  let wanted = false
  let client: PostHogLike | null = null
  let loading: Promise<PostHogLike | null> | null = null

  const send = (event: string, props: Record<string, unknown>, options?: { send_instantly: true }) => {
    if (!wanted || !client) return
    try {
      if (options) client.capture(event, props, options)
      else client.capture(event, props)
    } catch {
      // Estatística nunca quebra o site.
    }
  }

  return {
    configured,
    active: () => wanted && client !== null,
    async enable() {
      if (!configured) return
      wanted = true
      loading ??= load().catch(() => null)
      const ph = await loading
      if (!ph) {
        loading = null // falhou (offline, bloqueador): tenta de novo numa próxima permissão
        return
      }
      if (client || !wanted) return
      try {
        ph.init(key!, posthogConfig(host!, () => wanted))
        client = ph
      } catch {
        // idem
      }
    },
    disable() {
      wanted = false
    },
    track(event, props) {
      // Os links do site abrem na mesma aba. Sem `send_instantly`, o SDK compacta o corpo de forma assíncrona e a
      // página descarrega antes do envio: o clique se perde. Com ele, a compactação é síncrona e o envio (fetch com
      // keepalive) começa ainda no clique, sobrevivendo à troca de página.
      send(event, props, { send_instantly: true })
    },
    pageview(lang) {
      send('$pageview', { lang })
    },
  }
}

/** Instância do site, com a chave e o host do build. */
export const analytics = createAnalytics({
  key: import.meta.env.VITE_POSTHOG_SITE_KEY,
  host: import.meta.env.VITE_POSTHOG_HOST,
})
