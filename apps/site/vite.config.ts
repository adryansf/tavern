import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Páginas legais linkadas pelo rodapé que ainda não existem (chegam numa task seguinte, que remove esta lista).
const NOT_YET_BUILT = new Set(['/privacidade', '/privacidade/app', '/termos', '/en/privacy', '/en/privacy/app', '/en/terms'])

export default defineConfig({
  plugins: [
    tanstackStart({
      prerender: {
        enabled: true,
        crawlLinks: true,
        failOnError: true,
        filter: (page) => !NOT_YET_BUILT.has(page.path),
      },
      pages: [{ path: '/404', prerender: { enabled: true, outputPath: '/404.html' } }],
    }),
    viteReact(),
  ],
})
