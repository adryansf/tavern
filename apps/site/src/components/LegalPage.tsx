import { Marked, type Tokens } from 'marked'
import { LINKS, SITE_URL } from '../config'
import { dict, htmlLang, type Lang } from '../i18n'
import { hrefFor, pagePath, type PageId } from '../seo/pages'
import { Footer } from './Footer'
import { Header } from './Header'
// Os documentos são a fonte única (também lidos no GitHub); entram como texto no build e viram HTML aqui.
import privacyApp from '../../../../docs/PRIVACY.md?raw'
import privacySitePt from '../../../../docs/PRIVACY_SITE.md?raw'
import privacySiteEn from '../../../../docs/PRIVACY_SITE.en.md?raw'
import terms from '../../../../docs/TERMS.md?raw'

type LegalId = Exclude<PageId, 'home'>

/** Documento de cada página e o idioma em que ele está escrito. */
const DOCS: Record<LegalId, Record<Lang, { source: string; lang: Lang }>> = {
  privacy: { pt: { source: privacySitePt, lang: 'pt' }, en: { source: privacySiteEn, lang: 'en' } },
  // Os documentos do app só existem em português.
  privacyApp: { pt: { source: privacyApp, lang: 'pt' }, en: { source: privacyApp, lang: 'pt' } },
  terms: { pt: { source: terms, lang: 'pt' }, en: { source: terms, lang: 'pt' } },
}

/** Página de cada documento; com idioma fixo quando o documento tem versão por idioma. */
const DOC_PAGES: Record<string, { id: LegalId; lang?: Lang }> = {
  'PRIVACY.md': { id: 'privacyApp' },
  'PRIVACY_SITE.md': { id: 'privacy', lang: 'pt' },
  'PRIVACY_SITE.en.md': { id: 'privacy', lang: 'en' },
  'TERMS.md': { id: 'terms' },
}

/**
 * Links dos documentos, que são escritos para o GitHub: outro documento legal vira a página do site no idioma
 * atual, URLs absolutas do site viram caminhos locais e o resto do repositório aponta para o GitHub.
 */
function rewriteHref(href: string, lang: Lang): string {
  if (href.startsWith(`${SITE_URL}/`)) return href.slice(SITE_URL.length)
  if (/^([a-z]+:|#|\/)/i.test(href)) return href
  const [file = '', hash] = href.split('#')
  const page = DOC_PAGES[file]
  if (page) return hrefFor(pagePath(page.id, page.lang ?? lang)) + (hash ? `#${hash}` : '')
  const repoPath = new URL(href, 'https://repo.invalid/docs/').pathname.slice(1)
  return `${LINKS.github}/blob/main/${repoPath}`
}

function renderMarkdown(source: string, lang: Lang): string {
  const marked = new Marked({
    async: false,
    gfm: true,
    walkTokens(token) {
      if (token.type === 'link') (token as Tokens.Link).href = rewriteHref((token as Tokens.Link).href, lang)
    },
  })
  return marked.parse(source) as string
}

export function LegalPage({ id, lang }: { id: LegalId; lang: Lang }) {
  const t = dict(lang).legal
  const doc = DOCS[id][lang]
  const translated = doc.lang === lang
  return (
    <>
      <Header lang={lang} path={pagePath(id, lang)} />
      <main className="legal wrap">
        {!translated && (
          <p className="legal__notice" role="note">
            {t.notTranslated}
          </p>
        )}
        <div
          className="legal__doc"
          lang={translated ? undefined : htmlLang(doc.lang)}
          dangerouslySetInnerHTML={{ __html: renderMarkdown(doc.source, lang) }}
        />
        <p className="legal__back">
          <a href={hrefFor(pagePath('home', lang))}>{t.backHome}</a>
        </p>
      </main>
      <Footer lang={lang} />
    </>
  )
}
