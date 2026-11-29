// Gera public/sitemap.xml e public/robots.txt (fora do git; ver apps/site/.gitignore).
import { writeFileSync } from 'node:fs'
import { robotsTxt, sitemapXml } from '../src/seo/head.ts'

const pub = new URL('../public/', import.meta.url)
writeFileSync(new URL('sitemap.xml', pub), sitemapXml())
writeFileSync(new URL('robots.txt', pub), robotsTxt())
console.log('[seo] public/: sitemap.xml, robots.txt')
