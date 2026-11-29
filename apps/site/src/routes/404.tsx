import { createFileRoute } from '@tanstack/react-router'
import { NotFoundPage } from '../components/NotFoundPage'

export const Route = createFileRoute('/404')({
  head: () => ({
    meta: [{ title: 'Página não encontrada · Page not found — Tavern' }, { name: 'robots', content: 'noindex' }],
  }),
  component: NotFoundPage,
})
