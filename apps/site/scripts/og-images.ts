// Gera as imagens de prévia (Open Graph / Twitter), 1200×630, uma por página e idioma, a partir da marca
// (apps/desktop/scripts/brand.mjs) e dos textos de src/seo/og.ts: a home em public/og-<lang>.png e as demais em
// public/og/<página>-<lang>.png. Saídas fora do git (ver apps/site/.gitignore).
import { Resvg } from '@resvg/resvg-js'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MARK_SILHOUETTE, PALETTE as P, WORDMARK_SILHOUETTE, mark, markDefs, wordmark } from '../src/brand.ts'
import { OG_HEIGHT, OG_WIDTH, ogCard, ogImagePath, type OgCard } from '../src/seo/og.ts'
import { PAGES } from '../src/seo/pages.ts'

const require = createRequire(import.meta.url)
const wawoff2 = require('wawoff2') as { decompress(input: Uint8Array): Promise<Uint8Array> }

const W = OG_WIDTH
const H = OG_HEIGHT
const FAMILY = 'Bricolage Grotesque'

// O resvg não lê woff2 nem aplica o eixo de peso de fontes variáveis: usamos os arquivos estáticos 400 e 700 da
// mesma fonte do site (@fontsource), descompactados para TTF num diretório temporário. Sem fontes do sistema, a
// imagem sai igual em qualquer máquina.
const fontDir = mkdtempSync(join(tmpdir(), 'tavern-og-'))
const fontFiles: string[] = []
for (const weight of [400, 700]) {
  const woff2 = require.resolve(`@fontsource/bricolage-grotesque/files/bricolage-grotesque-latin-${weight}-normal.woff2`)
  const file = join(fontDir, `bricolage-grotesque-${weight}.ttf`)
  writeFileSync(file, await wawoff2.decompress(readFileSync(woff2)))
  fontFiles.push(file)
}

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Quebra gulosa por palavras em linhas de até `max` caracteres. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = []
  for (const word of text.split(/\s+/)) {
    const last = lines[lines.length - 1]
    if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/** Corta em `max` linhas, com reticências na última quando sobra texto. */
function fit(lines: string[], max: number): string[] {
  if (lines.length <= max) return lines
  const kept = lines.slice(0, max)
  kept[max - 1] = `${kept[max - 1]!.replace(/[\s,.;:—-]+$/, '')}…`
  return kept
}

function scene(card: OgCard): string {
  // Larguras medidas com a fonte: ~0,53 em por caractere; o texto cabe entre x 520 e 1150.
  const textX = 520
  const titleSize = 52
  const subtitleSize = 28
  const tspans = (lines: string[], top: number, step: number) =>
    lines.map((line, i) => `<tspan x="${textX}" y="${top + i * step}">${escapeXml(line)}</tspan>`).join('')
  const title = wrap(card.title, 21)
  const titleTop = 290
  // Subtítulo corrido, sem encostar no endereço: até quatro linhas sob um título de uma linha, senão duas.
  const subtitle = fit(wrap(card.subtitle, 42), title.length > 1 ? 2 : 4)
  const subtitleTop = titleTop + (title.length - 1) * titleSize * 1.15 + 58
  // Emblema no quadro de 512 (conteúdo em y 22–494) e wordmark (x 322–1148, y 96–224), com sombras à parte:
  // filtro sobre gradiente cria degraus no resvg.
  const ms = 0.8
  const mx = 50
  const my = (H - 472 * ms) / 2 - 22 * ms
  const ws = 0.62
  const wx = textX - 322 * ws
  const wy = 118 - 96 * ws
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${markDefs('m-')}
    <radialGradient id="bg" cx="34%" cy="46%" r="80%">
      <stop offset="0%" stop-color="${P.bgCenter}"/><stop offset="55%" stop-color="${P.bgMid}"/><stop offset="100%" stop-color="${P.bgEdge}"/>
    </radialGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${P.gold}" stop-opacity=".2"/><stop offset="100%" stop-color="${P.gold}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="title" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${P.goldHi}"/><stop offset="100%" stop-color="${P.gold}"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="9" stdDeviation="9" flood-color="#050403" flood-opacity=".7"/></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="${mx + 256 * ms}" cy="${H / 2}" r="300" fill="url(#glow)"/>
  <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="18" fill="none" stroke="${P.bronze}" stroke-opacity=".55" stroke-width="2"/>
  <g transform="translate(${mx} ${my}) scale(${ms})"><g fill="#000" filter="url(#shadow)">${MARK_SILHOUETTE}</g>${mark('m-')}</g>
  <g transform="translate(${wx} ${wy}) scale(${ws})"><g filter="url(#shadow)">${WORDMARK_SILHOUETTE}</g>${wordmark('m-')}</g>
  <text font-family="${FAMILY}" font-size="${titleSize}" font-weight="700" fill="url(#title)">${tspans(title, titleTop, titleSize * 1.15)}</text>
  <text font-family="${FAMILY}" font-size="${subtitleSize}" font-weight="400" fill="${P.cream}" fill-opacity=".82">${tspans(subtitle, subtitleTop, subtitleSize * 1.3)}</text>
  <text x="${textX}" y="${H - 64}" font-family="${FAMILY}" font-size="24" fill="${P.gold}">${escapeXml(card.address)}</text>
</svg>`
}

try {
  const pub = new URL('../public/', import.meta.url)
  mkdirSync(new URL('og/', pub), { recursive: true })
  const written: string[] = []
  for (const page of PAGES) for (const lang of ['pt', 'en'] as const) {
    const png = new Resvg(scene(ogCard(page.id, lang)), {
      fitTo: { mode: 'original' },
      font: { loadSystemFonts: false, fontFiles, defaultFontFamily: FAMILY },
    })
      .render()
      .asPng()
    const out = ogImagePath(page.id, lang).slice(1)
    writeFileSync(new URL(out, pub), png)
    written.push(out)
  }
  console.log(`[og] public/: ${written.join(', ')} (${W}×${H})`)
} finally {
  rmSync(fontDir, { recursive: true, force: true })
}
