import type { Lang } from '../i18n'
import { Community } from './Community'
import { Download } from './Download'
import { Features } from './Features'
import { Footer } from './Footer'
import { Games } from './Games'
import { Header } from './Header'
import { Hero } from './Hero'
import { LanguageBanner } from './LanguageBanner'
import { Privacy } from './Privacy'
import { Support } from './Support'

export function HomePage({ lang }: { lang: Lang }) {
  return (
    <>
      {lang === 'pt' && <LanguageBanner />}
      <Header lang={lang} />
      <main>
        <Hero lang={lang} />
        <Features lang={lang} />
        <Games lang={lang} />
        <Privacy lang={lang} />
        <Download lang={lang} />
        <Community lang={lang} />
        <Support lang={lang} />
      </main>
      <Footer lang={lang} />
    </>
  )
}
