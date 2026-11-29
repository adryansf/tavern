import { expect, test } from 'vitest'
import { AUTOMATED_GAMES } from '../src/games'

const LANGS = ['pt', 'en'] as const

test('cada jogo com automação tem textos nos dois idiomas e capturas com legenda e alt', () => {
  expect(AUTOMATED_GAMES.length).toBeGreaterThan(0)
  expect(new Set(AUTOMATED_GAMES.map((g) => g.id)).size).toBe(AUTOMATED_GAMES.length)
  for (const game of AUTOMATED_GAMES) {
    expect(game.name.trim()).not.toBe('')
    for (const lang of LANGS) {
      expect(game.summary[lang].trim()).not.toBe('')
      expect(game.automates[lang].length).toBe(game.automates.pt.length)
      for (const item of game.automates[lang]) expect(item.trim()).not.toBe('')
      for (const shot of game.shots) {
        expect(shot.caption[lang].trim()).not.toBe('')
        expect(shot.alt[lang].trim()).not.toBe('')
      }
    }
  }
})

test('a automação do PokéIdle é descrita como no README', () => {
  const poke = AUTOMATED_GAMES.find((g) => g.id === 'pokeidle')!
  expect(poke.automates.pt).toEqual(['Hunt', 'Captura', 'Loja', 'Rotinas', 'Coleção', 'Passe de batalha', 'PVP'])
})
