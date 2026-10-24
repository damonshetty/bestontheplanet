import Link from 'next/link'

import { JsonLd } from '@/components/json-ld'
import { PeoplesRank } from '@/components/shell'
import { getHome } from '@/lib/data'
import { movementText } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl, SITE_NAME, siteUrl } from '@/lib/site'

export const metadata = pageMetadata({
  title: 'Best on the planet right now',
  description: 'Who is best on the planet right now, scored from verified results. Unofficial live form rankings.',
  path: '/',
})

export default async function HomePage() {
  const { rankings, hubs } = await getHome()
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
      <header className="hero">
        <p className="kicker">Live form · algorithm rank</p>
        <h1>Who is the best on the planet right now?</h1>
        <p className="dek">
          One question for each sport, answered from verified results over a rolling window. The method is published.
          A People&apos;s rank will sit beside it later, and will not be mixed in.
        </p>
      </header>
      <div className="layout">
        <section>
          <h2>Launch rankings</h2>
          {rankings.length === 0 ? (
            <p className="empty">No categories yet. Add one in the admin, then recompute.</p>
          ) : (
            <ol className="index">
              {rankings.map((ranking, index) => (
                <li key={ranking.slug}>
                  <Link href={`/${ranking.slug}`}>
                    <span className="num">{String(index + 1).padStart(2, '0')}</span>
                    <span className="sport">{ranking.name}</span>
                    <span className="leader">
                      {ranking.leader
                        ? `${ranking.leader}${ranking.movementLabel ? ` · ${movementText(ranking.movementLabel, ranking.movement)}` : ''}`
                        : 'No ranking yet'}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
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
        </section>
        <PeoplesRank />
      </div>
    </>
  )
}
