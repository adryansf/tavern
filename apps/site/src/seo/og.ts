// Imagens de prévia (Open Graph / Twitter): uma por página e idioma, geradas por scripts/og-images.ts.
// Importável pelo Node puro: só imports com extensão `.ts` e tipos apagáveis.
import { SITE_URL } from '../config.ts'
import { dict, type Lang } from '../i18n/index.ts'
import { hrefFor, pagePath, type PageId } from './pages.ts'

export const OG_WIDTH = 1200
export const OG_HEIGHT = 630

/**
 * Caminho público da imagem. A home mantém `/og-<lang>.png` (endereço que redes sociais já guardaram em cache);
 * as demais ficam em `/og/<página>-<lang>.png`.
 */
export function ogImagePath(id: PageId, lang: Lang): string {
  return id === 'home' ? `/og-${lang}.png` : `/og/${id}-${lang}.png`
}

export function ogImageUrl(id: PageId, lang: Lang): string {
  return `${SITE_URL}${ogImagePath(id, lang)}`
}

/** O que a imagem mostra: título grande, texto de apoio, endereço no pé, e o texto alternativo. */
export type OgCard = { title: string; subtitle: string; address: string; alt: string }

export function ogCard(id: PageId, lang: Lang): OgCard {
  const t = dict(lang)
  const host = SITE_URL.replace(/^https?:\/\//, '')
  const address = id === 'home' ? host : `${host}${hrefFor(pagePath(id, lang)).replace(/\/$/, '')}`
  switch (id) {
    case 'home':
      return { title: t.hero.title, subtitle: t.hero.subtitle, address, alt: t.meta.ogAlt }
    case 'privacy':
      return { title: t.legal.privacyTitle, subtitle: t.legal.privacyDescription, address, alt: `Tavern — ${t.legal.privacyTitle}` }
    case 'privacyApp':
      return {
        title: t.legal.privacyAppTitle,
        subtitle: t.legal.privacyAppDescription,
        address,
        alt: `Tavern — ${t.legal.privacyAppTitle}`,
      }
    case 'terms':
      return { title: t.legal.termsTitle, subtitle: t.legal.termsDescription, address, alt: `Tavern — ${t.legal.termsTitle}` }
  }
}
