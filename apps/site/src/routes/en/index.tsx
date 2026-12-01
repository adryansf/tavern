import { createFileRoute } from '@tanstack/react-router'
import { HomePage } from '../../components/HomePage'
import { release } from '../../release/data'
import { pageHead, softwareApplicationJsonLd } from '../../seo/head'

export const Route = createFileRoute('/en/')({
  head: () => pageHead('home', 'en', { jsonLd: softwareApplicationJsonLd(release, 'en') }),
  component: () => <HomePage lang="en" />,
})
