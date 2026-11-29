/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Chave do projeto "Tavern Site" no PostHog; ausente (dev local, forks) = sem banner e sem envio. */
  readonly VITE_POSTHOG_SITE_KEY?: string
  /** Host de ingestão do PostHog (ex.: https://us.i.posthog.com). */
  readonly VITE_POSTHOG_HOST?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
