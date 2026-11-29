import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../components/LegalPage'
import { pageHead } from '../seo/head'

export const Route = createFileRoute('/termos')({
  head: () => pageHead('terms', 'pt'),
  component: () => <LegalPage id="terms" lang="pt" />,
})
