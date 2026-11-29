import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '../../components/LegalPage'
import { pageHead } from '../../seo/head'

export const Route = createFileRoute('/privacidade/app')({
  head: () => pageHead('privacyApp', 'pt'),
  component: () => <LegalPage id="privacyApp" lang="pt" />,
})
