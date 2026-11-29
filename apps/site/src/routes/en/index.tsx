import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/en/')({
  component: () => <h1>Tavern</h1>,
})
