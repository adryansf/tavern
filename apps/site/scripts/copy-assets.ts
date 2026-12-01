// Copia para public/ as capturas (docs/images), os ícones do app e os SVGs da marca, e escreve o site.webmanifest.
// Tudo o que este script escreve é gerado e fica fora do git (ver apps/site/.gitignore).
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { PALETTE, emblemSvg, wordmarkSvg } from '../src/brand.ts'
import { dict } from '../src/i18n/index.ts'

const repo = new URL('../../../', import.meta.url)
const pub = new URL('../public/', import.meta.url)

const images = new URL('docs/images/', repo)
const imagesOut = new URL('images/', pub)
mkdirSync(imagesOut, { recursive: true })
const shots = readdirSync(images).filter((name) => name.endsWith('.png'))
for (const name of shots) copyFileSync(new URL(name, images), new URL(name, imagesOut))

const icons = new URL('apps/desktop/build/icons/', repo)
const sizes = ['32x32', '256x256', '512x512']
for (const size of sizes) copyFileSync(new URL(`${size}.png`, icons), new URL(`${size}.png`, pub))

const brandOut = new URL('brand/', pub)
mkdirSync(brandOut, { recursive: true })
writeFileSync(new URL('emblem.svg', brandOut), emblemSvg())
writeFileSync(new URL('wordmark.svg', brandOut), wordmarkSvg())

// Manifesto: nome, ícones e cores quando alguém adiciona o site à tela inicial.
const manifest = {
  name: 'Tavern',
  short_name: 'Tavern',
  description: dict('pt').meta.description,
  lang: 'pt-BR',
  start_url: '/',
  display: 'browser',
  background_color: PALETTE.bgEdge,
  theme_color: PALETTE.bgEdge,
  icons: [
    { src: '/256x256.png', sizes: '256x256', type: 'image/png' },
    { src: '/512x512.png', sizes: '512x512', type: 'image/png' },
  ],
}
writeFileSync(new URL('site.webmanifest', pub), `${JSON.stringify(manifest, null, 2)}\n`)

console.log(`[assets] public/: ${shots.length} capturas, ${sizes.length} ícones, 2 SVGs da marca, site.webmanifest`)
