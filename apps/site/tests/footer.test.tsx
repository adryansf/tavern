import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'

// Build com chave do PostHog: o rodapé ganha o botão que reabre o aviso de consentimento.
vi.mock('../src/privacy/analytics.ts', () => ({ analytics: { configured: true, track() {} } }))

test.each([
  ['pt', 'Preferências de privacidade'],
  ['en', 'Privacy preferences'],
] as const)('com estatísticas configuradas, o rodapé %s tem o botão de preferências', async (lang, label) => {
  const { Footer } = await import('../src/components/Footer.tsx')
  const html = renderToString(<Footer lang={lang} />)
  expect(html).toContain(label)
  expect(html).toContain('data-consent-opener')
  expect(html).toContain('type="button"')
})
