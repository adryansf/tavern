import { analytics } from '../privacy/analytics'
import { LINKS } from '../config'
import { AUTOMATED_GAMES } from '../games'
import { dict, type Lang } from '../i18n'
import { Screenshot } from './Screenshot'

/** Jogos com automação: uma entrada por jogo de src/games.ts, mais o convite para pedir o próximo no Discord. */
export function Games({ lang }: { lang: Lang }) {
  const t = dict(lang).games
  return (
    <section id="jogos" className="section section--band" aria-labelledby="jogos-title">
      <div className="wrap">
        <div className="section__head">
          <h2 id="jogos-title" className="section__title">
            {t.title}
          </h2>
          <p className="section__intro">{t.intro}</p>
        </div>

        <ul className="games">
          {AUTOMATED_GAMES.map((game) => (
            <li key={game.id} className="game">
              <div className="game__text">
                <h3 className="game__name">{game.name}</h3>
                <p>{game.summary[lang]}</p>
                <p className="game__label" id={`jogo-${game.id}-auto`}>
                  {t.automates}
                </p>
                <ul className="game__tags" aria-labelledby={`jogo-${game.id}-auto`}>
                  {game.automates[lang].map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="game__shots">
                {game.shots.map((shot) => (
                  <figure key={shot.name} className="frame">
                    <Screenshot lang={lang} name={shot.name} alt={shot.alt[lang]} />
                    <figcaption>{shot.caption[lang]}</figcaption>
                  </figure>
                ))}
              </div>
            </li>
          ))}
        </ul>

        <div className="games__next">
          <div>
            <h3>{t.more.title}</h3>
            <p>{t.more.body}</p>
          </div>
          <a
            className="btn btn--quiet"
            href={LINKS.discord}
            onClick={() => analytics.track('discord_clicked', { location: 'jogos' })}
          >
            {t.more.cta}
          </a>
        </div>
      </div>
    </section>
  )
}
