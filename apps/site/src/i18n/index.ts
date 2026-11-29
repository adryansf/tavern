import { en } from './en.ts'
import { pt, type Dict } from './pt.ts'

export type Lang = 'pt' | 'en'
export type { Dict }

export function dict(lang: Lang): Dict {
  return lang === 'pt' ? pt : en
}

/** Idioma de uma rota: tudo sob `/en` é inglês; o resto, português. */
export function langFromPath(path: string): Lang {
  return path === '/en' || path.startsWith('/en/') ? 'en' : 'pt'
}

/** Valor de `<html lang>` para o idioma. */
export function htmlLang(lang: Lang): string {
  return lang === 'pt' ? 'pt-BR' : 'en'
}

/** Preenche `{chave}` num texto do dicionário. */
export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match)
}
