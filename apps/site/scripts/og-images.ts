// Gera as imagens de prévia (Open Graph / Twitter) public/og-pt.png e public/og-en.png, 1200×630, a partir da marca
// (apps/desktop/scripts/brand.mjs) e da frase do hero. Saídas fora do git (ver apps/site/.gitignore).
import { Resvg } from '@resvg/resvg-js'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MARK_SILHOUETTE, PALETTE as P, WORDMARK_SILHOUETTE, mark, markDefs, wordmark } from '../src/brand.ts'
import { dict, type Lang } from '../src/i18n/index.ts'

const require = createRequire(import.meta.url)
const wawoff2 = require('wawoff2') as { decompress(input: Uint8Array): Promise<Uint8Array> }

const W = 1200
const H = 630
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

function scene(lang: Lang): string {
  const t = dict(lang)
  // Larguras medidas com a fonte: ~0,53 em por caractere; o texto cabe entre x 520 e 1150.
  const textX = 520
  const titleSize = 52
  const subtitleSize = 28
  const tspans = (lines: string[], top: number, step: number) =>
    lines.map((line, i) => `<tspan x="${textX}" y="${top + i * step}">${escapeXml(line)}</tspan>`).join('')
  const title = wrap(t.hero.title, 21)
  const titleTop = 290
  // Subtítulo corrido, no máximo duas linhas, para não encostar no endereço.
  const subtitle = wrap(t.hero.subtitle, 42)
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
  <text x="${textX}" y="${H - 64}" font-family="${FAMILY}" font-size="24" fill="${P.gold}">tavern.adryanfreitas.dev</text>
</svg>`
}

try {
  const pub = new URL('../public/', import.meta.url)
  for (const lang of ['pt', 'en'] as const) {
    const png = new Resvg(scene(lang), {
      fitTo: { mode: 'original' },
      font: { loadSystemFonts: false, fontFiles, defaultFontFamily: FAMILY },
    })
      .render()
      .asPng()
    writeFileSync(new URL(`og-${lang}.png`, pub), png)
  }
  console.log(`[og] public/: og-pt.png, og-en.png (${W}×${H})`)
} finally {
  rmSync(fontDir, { recursive: true, force: true })
}
