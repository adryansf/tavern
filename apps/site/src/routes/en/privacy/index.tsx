import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../../../components/LegalPage'
import { pageHead } from '../../../seo/head'

export const Route = createFileRoute('/en/privacy/')({
  head: () => pageHead('privacy', 'en'),
  component: () => <LegalPage id="privacy" lang="en" />,
})
