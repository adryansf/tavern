import { en } from './en'
import { pt, type Dict } from './pt'

export type Lang = 'pt' | 'en'
export type { Dict }

export function dict(lang: Lang): Dict {
  return lang === 'pt' ? pt : en
}
