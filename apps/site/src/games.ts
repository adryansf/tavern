import type { Shot } from './components/Screenshot'
import type { Lang } from './i18n'

/** Texto nos dois idiomas do site; o tipo obriga a escrever os dois. */
type Text = Record<Lang, string>

export type AutomatedGame = {
  id: string
  name: string
  /** Uma ou duas frases sobre o jogo no Tavern. */
  summary: Text
  /** O que a automação faz nesse jogo (README, seção do jogo). */
  automates: Record<Lang, string[]>
  /** Capturas do modo de demonstração (docs/images), com legenda curta. */
  shots: { name: Shot; caption: Text; alt: Text }[]
}

/**
 * Jogos com automação, na ordem em que aparecem no site. Para um jogo novo basta acrescentar uma entrada aqui
 * (e as capturas em docs/images). Nada além do que o README diz sobre o jogo.
 */
export const AUTOMATED_GAMES: AutomatedGame[] = [
  {
    id: 'pokeidle',
    name: 'PokéIdle',
    summary: {
      pt: 'O primeiro jogo com automação. Cada conta escolhe como se conecta: pelo navegador, com o jogo de verdade numa janela embutida, ou por conexão direta, sem janela e com poucos MB por conta.',
      en: 'The first game with automation. Each account picks how it connects: through the browser, with the real game in an embedded window, or a direct connection, with no window and only a few MB per account.',
    },
    automates: {
      pt: ['Hunt', 'Captura', 'Loja', 'Rotinas', 'Coleção', 'Passe de batalha', 'PVP'],
      en: ['Hunt', 'Catch', 'Shop', 'Routines', 'Collection', 'Battle pass', 'PVP'],
    },
    shots: [
      {
        name: 'mapa',
        caption: { pt: 'Mapa e melhores hunts', en: 'Map and best hunts' },
        alt: {
          pt: 'Mapa com as melhores hunts para o Pokémon da conta',
          en: 'Map with the best hunts for the account’s Pokémon',
        },
      },
      {
        name: 'pvp',
        caption: { pt: 'PVP', en: 'PVP' },
        alt: { pt: 'Painel de PVP com rank e fila de cada conta', en: 'PVP panel with rank and queue for each account' },
      },
      {
        name: 'mercado',
        caption: { pt: 'Mercado (análise e sniper)', en: 'Market (analysis and sniper)' },
        alt: {
          pt: 'Mercado com menor preço, média de 7 dias e desconto',
          en: 'Market with lowest price, 7-day average and discount',
        },
      },
      {
        name: 'colecao',
        caption: { pt: 'Coleção', en: 'Collection' },
        alt: { pt: 'Critérios da coleção automática', en: 'Automatic collection criteria' },
      },
    ],
  },
]
