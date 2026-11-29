import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { PAGES, hrefFor } from './src/seo/pages.ts'

export default defineConfig({
  plugins: [
    tanstackStart({
      prerender: {
        enabled: true,
        crawlLinks: true,
        failOnError: true,
      },
      // Todas as páginas entram explicitamente (não dependem de algum link chegar até elas), mais o 404.html.
      // Com barra final, como nos links (hrefFor), para o crawler não renderizar cada página duas vezes.
      pages: [
        ...PAGES.flatMap((page) => [{ path: hrefFor(page.pt) }, { path: hrefFor(page.en) }]),
        { path: '/404', prerender: { enabled: true, outputPath: '/404.html' } },
      ],
    }),
    viteReact(),
  ],
})
