import { HeadContent, Outlet, Scripts, createRootRoute, useRouterState } from '@tanstack/react-router'
import type { CSSProperties, ReactNode } from 'react'
import { paletteVars } from '../brand'
import { htmlLang, langFromPath } from '../i18n'
import appCss from '../styles/app.css?url'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'color-scheme', content: 'dark' },
      { title: 'Tavern' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/32x32.png' },
      { rel: 'apple-touch-icon', sizes: '256x256', href: '/256x256.png' },
    ],
  }),
  component: RootComponent,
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
        <Scripts />
      </body>
    </html>
  )
}
