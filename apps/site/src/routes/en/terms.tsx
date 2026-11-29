import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../../components/LegalPage'
import { pageHead } from '../../seo/head'

export const Route = createFileRoute('/en/terms')({
  head: () => pageHead('terms', 'en'),
  component: () => <LegalPage id="terms" lang="en" />,
})
