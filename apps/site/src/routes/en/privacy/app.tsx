import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../../../components/LegalPage'
import { pageHead } from '../../../seo/head'

export const Route = createFileRoute('/en/privacy/app')({
  head: () => pageHead('privacyApp', 'en'),
  component: () => <LegalPage id="privacyApp" lang="en" />,
})
