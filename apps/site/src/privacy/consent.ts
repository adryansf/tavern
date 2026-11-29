/**
 * Escolha sobre as estatísticas do site (docs/PRIVACY_SITE.md, "Cookies e armazenamento local").
 * Fica só em `localStorage['tavern-site:consent']`; qualquer falha do armazenamento vira "sem escolha".
 */

export const CONSENT_KEY = 'tavern-site:consent'
/** Sobe quando o aviso do site mudar o que é coletado: todo mundo volta a ser perguntado. */
export const CONSENT_VERSION = 1
export const CONSENT_MAX_AGE_DAYS = 365

export type ConsentChoice = 'granted' | 'denied'
export type ConsentState = 'off' | 'ask' | 'granted' | 'denied'

export interface StoredConsent {
  choice: ConsentChoice
  date: string
  version: number
}

const DAY_MS = 24 * 60 * 60 * 1000

export function readConsent(storage: Pick<Storage, 'getItem'> | null): StoredConsent | null {
  if (!storage) return null
  try {
    const raw = storage.getItem(CONSENT_KEY)
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const { choice, date, version } = value as Record<string, unknown>
    if ((choice !== 'granted' && choice !== 'denied') || typeof date !== 'string' || typeof version !== 'number') {
      return null
    }
    return { choice, date, version }
  } catch {
    return null
  }
}

export function saveConsent(storage: Pick<Storage, 'setItem'> | null, choice: ConsentChoice, now: Date): void {
  if (!storage) return
  const value: StoredConsent = { choice, date: now.toISOString(), version: CONSENT_VERSION }
  try {
    storage.setItem(CONSENT_KEY, JSON.stringify(value))
  } catch {
    // Armazenamento bloqueado: a escolha vale só nesta página e o site volta a perguntar.
  }
}

export function consentState(
  stored: StoredConsent | null,
  ctx: { now: Date; gpc: boolean; configured: boolean },
): ConsentState {
  if (!ctx.configured) return 'off'
  if (ctx.gpc) return 'denied'
  if (!stored || stored.version !== CONSENT_VERSION) return 'ask'
  const age = ctx.now.getTime() - Date.parse(stored.date)
  // Data inválida ou no futuro (relógio adiantado ao gravar, valor adulterado): pergunta de novo.
  if (!Number.isFinite(age) || age < 0 || age > CONSENT_MAX_AGE_DAYS * DAY_MS) return 'ask'
  return stored.choice
}

/** `localStorage` do navegador, ou `null` quando não existe ou o acesso lança erro (Safari privado, bloqueio). */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** Global Privacy Control ligado = recusa sem perguntar. */
export function gpcEnabled(): boolean {
  try {
    return (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true
  } catch {
    return false
  }
}

type Listener = () => void
const openListeners = new Set<Listener>()

/** Reabre o aviso de consentimento (link "Preferências de privacidade" do rodapé). */
export function openConsent(): void {
  for (const listener of openListeners) listener()
}

/** Usado pelo banner para ouvir `openConsent()`; devolve a função que cancela. */
export function onOpenConsent(listener: Listener): () => void {
  openListeners.add(listener)
  return () => {
    openListeners.delete(listener)
  }
}
