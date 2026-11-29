import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../../components/LegalPage'
import { pageHead } from '../../seo/head'

export const Route = createFileRoute('/privacidade/')({
  head: () => pageHead('privacy', 'pt'),
  component: () => <LegalPage id="privacy" lang="pt" />,
})
