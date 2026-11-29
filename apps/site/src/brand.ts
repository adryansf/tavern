// A marca vem do app (fonte única): cores e SVGs nunca são copiados para o site.
import {
  MARK_SILHOUETTE,
  PALETTE,
  WORDMARK_SILHOUETTE,
  emblemSvg,
  mark,
  markDefs,
  wordmark,
  wordmarkSvg,
} from '../../desktop/scripts/brand.mjs'

export { MARK_SILHOUETTE, PALETTE, WORDMARK_SILHOUETTE, emblemSvg, mark, markDefs, wordmark, wordmarkSvg }

export type PaletteKey = keyof typeof PALETTE

/** `goldHi` → `--gold-hi`: as cores da paleta como propriedades CSS (usadas em `<html style>`). */
export function paletteVars(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(PALETTE).map(([key, value]) => [`--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value]),
  )
}
