import { expect, test } from 'vitest'
import { CONSENT_KEY, CONSENT_MAX_AGE_DAYS, CONSENT_VERSION, consentState, readConsent, saveConsent } from '../src/privacy/consent'

const now = new Date('2026-12-01T00:00:00Z')

test('constantes', () => {
  expect(CONSENT_KEY).toBe('tavern-site:consent')
  expect(CONSENT_VERSION).toBe(2)
  expect(CONSENT_MAX_AGE_DAYS).toBe(365)
})

test('estados', () => {
  expect(consentState(null, { now, gpc: false, configured: false })).toBe('off')
  expect(consentState(null, { now, gpc: true, configured: true })).toBe('denied')
  expect(consentState(null, { now, gpc: false, configured: true })).toBe('ask')
  const ok = { choice: 'granted', date: '2026-11-30T00:00:00Z', version: CONSENT_VERSION } as const
  expect(consentState(ok, { now, gpc: false, configured: true })).toBe('granted')
  expect(consentState({ ...ok, version: 0 }, { now, gpc: false, configured: true })).toBe('ask')
  expect(consentState({ ...ok, date: '2025-11-30T00:00:00Z' }, { now, gpc: false, configured: true })).toBe('ask')
  expect(consentState(ok, { now, gpc: true, configured: true })).toBe('denied')
})

test('recusa guardada vale e data inválida volta a perguntar', () => {
  const no = { choice: 'denied', date: '2026-11-30T00:00:00Z', version: CONSENT_VERSION } as const
  expect(consentState(no, { now, gpc: false, configured: true })).toBe('denied')
  expect(consentState({ ...no, date: 'ontem' }, { now, gpc: false, configured: true })).toBe('ask')
})

test('data guardada no futuro volta a perguntar', () => {
  const future = { choice: 'granted', date: '2027-06-01T00:00:00Z', version: CONSENT_VERSION } as const
  expect(consentState(future, { now, gpc: false, configured: true })).toBe('ask')
})

test('storage que lança erro não quebra', () => {
  const bad = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  expect(readConsent(bad)).toBeNull()
  expect(() => saveConsent(bad, 'granted', now)).not.toThrow()
  expect(readConsent({ getItem: () => '{oops' })).toBeNull()
  expect(readConsent(null)).toBeNull()
  expect(() => saveConsent(null, 'denied', now)).not.toThrow()
})

test('saveConsent grava escolha, data e versão na chave do site; readConsent lê de volta', () => {
  const mem = new Map<string, string>()
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
  saveConsent(storage, 'denied', now)
  expect([...mem.keys()]).toEqual(['tavern-site:consent'])
  expect(readConsent(storage)).toEqual({ choice: 'denied', date: now.toISOString(), version: CONSENT_VERSION })
  // Formato estranho (outra forma de objeto) não é aceito.
  mem.set(CONSENT_KEY, JSON.stringify({ choice: 'talvez', date: now.toISOString(), version: CONSENT_VERSION }))
  expect(readConsent(storage)).toBeNull()
})
