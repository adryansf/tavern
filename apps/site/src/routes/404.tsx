import { createFileRoute } from '@tanstack/react-router'
import { NotFoundPage } from '../components/NotFoundPage'
import { NOT_FOUND_META } from '../seo/head'

export const Route = createFileRoute('/404')({
  head: () => ({ meta: NOT_FOUND_META }),
  component: NotFoundPage,
})
