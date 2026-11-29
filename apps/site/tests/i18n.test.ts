import { describe, expect, test } from 'vitest'
import { dict } from '../src/i18n'
import { en } from '../src/i18n/en'
import { pt } from '../src/i18n/pt'
import { LINKS, SITE_URL } from '../src/config'

function deepKeys(o: unknown, prefix = ''): string[] {
  if (Array.isArray(o)) return o.flatMap((v, i) => deepKeys(v, `${prefix}[${i}]`))
  if (o && typeof o === 'object')
    return Object.entries(o).flatMap(([k, v]) => deepKeys(v, prefix ? `${prefix}.${k}` : k))
  return [prefix]
}
function deepValues(o: unknown): unknown[] {
  if (Array.isArray(o)) return o.flatMap(deepValues)
  if (o && typeof o === 'object') return Object.values(o).flatMap(deepValues)
  return [o]
}

describe('dicionários', () => {
  test('en tem exatamente as mesmas chaves que pt, em qualquer profundidade', () => {
    expect(deepKeys(en)).toEqual(deepKeys(pt))
  })
  test('nenhum texto vazio', () => {
    for (const d of [pt, en]) for (const v of deepValues(d)) expect(String(v).trim()).not.toBe('')
  })
  test('placeholders iguais nos dois idiomas', () => {
    const ph = (o: unknown) => deepValues(o).map((v) => String(v).match(/\{\w+\}/g) ?? [])
    expect(ph(en)).toEqual(ph(pt))
  })
  test('dict(lang)', () => {
    expect(dict('pt')).toBe(pt)
    expect(dict('en')).toBe(en)
  })
})

describe('config', () => {
  test('valores fixos', () => {
    expect(SITE_URL).toBe('https://tavern.adryanfreitas.dev')
    expect(LINKS.discord).toBe('https://discord.gg/JN5jzrEEMe')
    expect(LINKS.github).toBe('https://github.com/adryansf/tavern')
    expect(LINKS.releasesLatest).toBe('https://github.com/adryansf/tavern/releases/latest')
    expect(LINKS.kofi).toBe('https://ko-fi.com/adryansf')
    expect(LINKS.livepixUnico).toBe('https://livepix.gg/adryansf/apoiador-supporter')
    expect(LINKS.livepixMensal).toBe(
      'https://livepix.gg/adryansf/apoiador-mensal-monthly-supporter',
    )
  })
})
