// Copia para public/ as capturas (docs/images), os ícones do app e os SVGs da marca.
// Tudo o que este script escreve é gerado e fica fora do git (ver apps/site/.gitignore).
import { copyFileSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { emblemSvg, wordmarkSvg } from '../src/brand.ts'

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

console.log(`[assets] public/: ${shots.length} capturas, ${sizes.length} ícones, 2 SVGs da marca`)
