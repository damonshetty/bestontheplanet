import Link from 'next/link'

import { JsonLd } from '@/components/json-ld'
import { CountUp } from '@/components/motion'
import { DemoFlag, PeoplesRank } from '@/components/shell'
import { getHome } from '@/lib/data'
import { movementText } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl, SITE_NAME, siteUrl } from '@/lib/site'
import { launchOrder, sportTheme } from '@/lib/sports'

export const metadata = pageMetadata({
  title: 'Best on the planet right now',
  description: 'Who is best on the planet right now, scored from verified results. Unofficial live form rankings.',
  path: '/',
})

export default async function HomePage() {
  const { rankings, hubs } = await getHome()
  const ordered = [...rankings].sort((a, b) => launchOrder(a.slug) - launchOrder(b.slug) || a.name.localeCompare(b.name))
  const website = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: siteUrl(),
    potentialAction: {
      '@type': 'SearchAction',
      target: `${absoluteUrl('/search')}?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  }
  return (
    <>
      <JsonLd data={website} />
      <header className="poster">
        <p className="kicker">Live form · algorithm rank · unofficial</p>
        <h1>
          <span className="poster-line">Who is best</span>
          <span className="poster-line">
            on the planet <em>right now.</em>
          </span>
        </h1>
        <p className="dek">
          One question for each sport, answered from verified results over a rolling window. The method is published.
          A People&apos;s rank will sit beside it later, and will not be mixed in.
        </p>
      </header>
      <DemoFlag on={ordered.some((ranking) => ranking.leaderIsDemo)} />
      <section>
        <h2 className="section-label">Launch rankings</h2>
        {ordered.length === 0 ? (
          <p className="empty">No categories yet. Add one in the admin, then recompute.</p>
        ) : (
          <ol className="board">
            {ordered.map((ranking, index) => {
              const theme = sportTheme(ranking.slug)
              return (
                <li key={ranking.slug}>
                  <Link href={`/${ranking.slug}`} className={`board-card ${theme.texture}`}>
                    <span className="board-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="board-sport">{ranking.name}</span>
                    <span className="board-epithet">{theme.epithet}</span>
                    <span className="board-leader">{ranking.leader ?? 'No ranking yet'}</span>
                    <span className="board-score">
                      {ranking.leaderScore == null ? (
                        '—'
                      ) : (
                        <CountUp value={ranking.leaderScore} decimals={2} />
                      )}
                    </span>
                    <span className={`move ${ranking.movementLabel ?? ''}`}>
                      {ranking.movementLabel ? movementText(ranking.movementLabel, ranking.movement) : 'Not computed'}
                    </span>
                    {ranking.leaderIsDemo ? <span className="demo-pill">Fictional</span> : null}
                  </Link>
                </li>
              )
            })}
          </ol>
        )}
      </section>
      <section className="section">
        <h2>Hubs</h2>
        <ul className="hub-list">
          {hubs.map((hub) => (
            <li key={hub.slug}>
              <Link href={`/${hub.slug}`}>
                <strong>{hub.name}</strong>
                <div>{hub.summary}</div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <PeoplesRank />
    </>
  )
}
