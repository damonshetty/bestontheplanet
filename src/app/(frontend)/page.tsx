import Link from 'next/link'

import { JsonLd } from '@/components/json-ld'
import { MoveChip } from '@/components/move-chip'
import { CountUp } from '@/components/motion'
import { DemoFlag } from '@/components/shell'
import { getHome } from '@/lib/data'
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
      <header className="mast">
        <p className="kicker">Live form · algorithm rank · unofficial</p>
        <h1>
          Who is best on the planet <em>right now</em>
        </h1>
        <p className="dek">
          One question for each sport, answered from verified results over a rolling window. A People&apos;s rank will
          sit beside it later, and will not be mixed in.
        </p>
      </header>
      <DemoFlag on={ordered.some((ranking) => ranking.leaderIsDemo)} />
      <section>
        <h2 className="section-label">Number one in each sport</h2>
        {ordered.length === 0 ? (
          <p className="empty">No categories yet. Add one in the admin, then recompute.</p>
        ) : (
          <>
            <p className="sheet-legend">
              <span>Sport</span>
              <span>Number one</span>
              <span>Score</span>
              <span>Since last week</span>
            </p>
            <ol className="sheet">
              {ordered.map((ranking, index) => {
                const theme = sportTheme(ranking.slug)
                return (
                  <li key={ranking.slug}>
                    <Link
                      href={`/${ranking.slug}`}
                      className={`sheet-row ${theme.texture}${index === 0 ? ' is-lead' : ''}`}
                    >
                      <span className="sheet-sport">
                        <span className="sheet-sport-name">{ranking.name}</span>
                        <span className="sheet-epithet">{theme.epithet}</span>
                      </span>
                      <span className="sheet-who">
                        <span className="sheet-place">No. 1</span>
                        <span className="sheet-name">
                          {ranking.leader ?? 'No ranking yet'}
                          {ranking.leaderIsDemo ? <span className="demo-pill">Fictional</span> : null}
                        </span>
                      </span>
                      {ranking.leaderScore == null ? (
                        <span className="sheet-score">—</span>
                      ) : (
                        <CountUp value={ranking.leaderScore} decimals={2} className="sheet-score" />
                      )}
                      {ranking.hasPrior ? <MoveChip label={ranking.movementLabel} movement={ranking.movement} /> : null}
                    </Link>
                  </li>
                )
              })}
            </ol>
          </>
        )}
        <p>
          <Link href="/methodology">How the score works</Link> is published.{' '}
          <Link href="/about">About this ranking</Link> says who runs the site, and what it will not claim.
        </p>
      </section>
      <section>
        <h2 className="section-label">Quizzes and daily games</h2>
        <p>
          <Link href="/quizzes">Quizzes</Link> mark each answer straight away. <Link href="/games">Daily games</Link> use the UK
          date, so everyone gets the same puzzle. Streaks stay on this device.
        </p>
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
    </>
  )
}
