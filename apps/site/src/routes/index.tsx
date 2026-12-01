import { createFileRoute } from '@tanstack/react-router'
import { HomePage } from '../components/HomePage'
import { release } from '../release/data'
import { pageHead, softwareApplicationJsonLd } from '../seo/head'

export const Route = createFileRoute('/')({
  head: () => pageHead('home', 'pt', { jsonLd: softwareApplicationJsonLd(release, 'pt') }),
  component: () => <HomePage lang="pt" />,
})
