import { HeadContent, Outlet, Scripts, createRootRoute, useRouterState } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'
import { PALETTE, paletteVars } from '../brand'
import { ConsentBanner } from '../components/ConsentBanner'
import { NotFoundPage } from '../components/NotFoundPage'
import { BOTTOM_DOCK_ID } from '../components/LanguageBanner'
import { htmlLang, langFromPath } from '../i18n'
import { NOT_FOUND_META } from '../seo/head'
import appCss from '../styles/app.css?url'

export const Route = createRootRoute({
  head: ({ matches }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'dark' },
      // Cor da barra do navegador no celular: a borda do fundo do site.
      { name: 'theme-color', content: PALETTE.bgEdge },
      { title: 'Tavern' },
      // Endereço desconhecido (o GitHub Pages serve 404.html e o roteador não acha rota): só a raiz casa.
      ...(matches.every((m) => m.routeId === '__root__') ? NOT_FOUND_META : []),
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/brand/emblem.svg' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/32x32.png' },
      { rel: 'apple-touch-icon', sizes: '256x256', href: '/256x256.png' },
      { rel: 'manifest', href: '/site.webmanifest' },
    ],
  }),
  component: RootComponent,
  notFoundComponent: NotFoundPage,
})

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

// A paleta do app vira propriedades CSS (--gold, --bg-edge…) direto no <html>, antes de a folha de estilo chegar.
const PALETTE_STYLE = paletteVars() as CSSProperties

function RootDocument({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <html lang={htmlLang(langFromPath(pathname))} style={PALETTE_STYLE}>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        {/* Avisos fixos no pé da tela (consentimento e faixa de idioma), empilhados sem se sobrepor. */}
        <div id={BOTTOM_DOCK_ID} className="bottom-dock">
          <ConsentBanner />
        </div>
        <Scripts />
      </body>
    </html>
  )
}
