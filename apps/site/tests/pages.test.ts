import { describe, expect, test } from 'vitest'
import { PAGES, alternatePath } from '../src/seo/pages'

describe('alternatePath', () => {
  test('pares conhecidos', () => {
    expect(alternatePath('/', 'en')).toBe('/en')
    expect(alternatePath('/en', 'pt')).toBe('/')
    expect(alternatePath('/en/privacy/app', 'pt')).toBe('/privacidade/app')
    expect(alternatePath('/termos', 'en')).toBe('/en/terms')
    expect(alternatePath('/privacidade', 'en')).toBe('/en/privacy')
  })
  test('barras finais e mesmo idioma', () => {
    expect(alternatePath('/en/', 'pt')).toBe('/')
    expect(alternatePath('/en/terms/', 'pt')).toBe('/termos')
    expect(alternatePath('/termos/', 'pt')).toBe('/termos')
    expect(alternatePath('/en/', 'en')).toBe('/en')
  })
  test('desconhecida vai para a home do idioma', () => {
    expect(alternatePath('/qualquer', 'en')).toBe('/en')
    expect(alternatePath('/en/qualquer', 'pt')).toBe('/')
  })
  test('PAGES cobre as quatro páginas', () => {
    expect(PAGES.map((p) => p.id)).toEqual(['home', 'privacy', 'privacyApp', 'terms'])
  })
})
