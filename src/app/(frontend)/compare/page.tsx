import type { Metadata } from 'next'

import { CompareFinder } from '@/components/compare-finder'
import { CompareSheet } from '@/components/compare-sheet'
import { DemoFlag } from '@/components/shell'
import { StaticCompare } from '@/components/static-compare'
import { loadComparison } from '@/lib/compare/load'
import type { CompareSearchParams } from '@/lib/compare/refs'
import { formatUkDate } from '@/lib/format'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'
import { absoluteUrl, isStaticExport } from '@/lib/site'

type Args = { searchParams: Promise<CompareSearchParams> }

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export async function generateMetadata({ searchParams }: Args): Promise<Metadata> {
  const loaded = await loadComparison(await searchParams)
  const names = loaded.players.map((player) => player.name)
  const title = names.length >= 2 ? names.join(' vs ') : 'Compare players'
  const description =
    names.length >= 2
      ? `Current form, rating bands and a draft forecast for ${names.join(', ')}.`
      : 'Compare two to four players on current form, rating bands and head-to-head records.'
  const meta = pageMetadata({ title, description, path: loaded.sharePath, indexable: false })
  const image = absoluteUrl(loaded.ogPath)
  return {
    ...meta,
    openGraph: {
      ...meta.openGraph,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image', images: [image] },
  }
}

export default async function ComparePage({ searchParams }: Args) {
  const loaded = await loadComparison(await searchParams)
  const { players, catalogue, missing, forecast } = loaded
  // The static copy is one saved HTML file for every ?p= address, so the browser reads the picks and builds the sheet.
  const staticCompare = isStaticExport()
  const selected = [
    ...players.map((player) => ({ key: player.ref.key, name: player.name, stroke: player.stroke })),
    ...missing.map((key) => ({ key, name: key, stroke: '#cfc4b4', missing: true })),
  ]

  return (
    <article>
      <p className="kicker">Head to head</p>
      <h1 className="page-title">Compare players</h1>
      <p className="dek">Two to four players. The address is the comparison, so the same link opens the same sheet.</p>
      <DemoFlag on={players.some((player) => player.isDemo) || catalogue.some((player) => player.isDemo)} />
      {staticCompare ? (
        <StaticCompare />
      ) : (
        <>
        <CompareFinder selected={selected} />
        <CompareSheet
          data={loaded}
          forecast={
            forecastsPublic() ? (
          <section className="section">
            <h2>{forecast.kind === 'order' ? 'Predicted order' : forecast.kind === 'match' ? 'Win probability' : 'Forecast'}</h2>
            {players.some((player) => player.isDemo) ? (
              <p className="meta">These names are fictional. The figures demonstrate the draft method.</p>
            ) : null}
            {forecast.kind === 'unavailable' ? <p className="empty">{forecast.reason}</p> : null}
            {forecast.kind === 'match' ? (
              <ul className="forecast-list">
                {forecast.outcomes.map((outcome) => {
                  const player = players.find((entry) => entry.personCode === outcome.personId)
                  return (
                    <li key={outcome.personId}>
                      <span className="forecast-name" style={{ color: player?.stroke }}>
                        {outcome.name}
                      </span>
                      <span className="forecast-pct">{percent(outcome.probability)}</span>
                      <span className="forecast-bar" aria-hidden="true">
                        <span style={{ width: percent(outcome.probability), background: player?.stroke ?? 'var(--brass)' }} />
                      </span>
                    </li>
                  )
                })}
                {forecast.draw != null && forecast.draw > 0 ? (
                  <li>
                    <span className="forecast-name">Draw</span>
                    <span className="forecast-pct">{percent(forecast.draw)}</span>
                    <span className="forecast-bar" aria-hidden="true">
                      <span style={{ width: percent(forecast.draw), background: 'var(--brass)' }} />
                    </span>
                  </li>
                ) : null}
              </ul>
            ) : null}
            {forecast.kind === 'order' ? (
              <ol className="finish-order">
                {forecast.places.map((place) => {
                  const player = players.find((entry) => entry.personCode === place.personId)
                  return (
                    <li key={place.personId}>
                      <span className="place">{place.place}</span>
                      <span style={{ color: player?.stroke }}>{place.name}</span>
                      <span className="forecast-pct">{percent(place.winProbability)} chance of first</span>
                    </li>
                  )
                })}
              </ol>
            ) : null}
            {forecast.kind !== 'unavailable' ? (
              <p className="meta">
                Ratings use verified results through {players[0]?.asOf ? formatUkDate(players[0].asOf) : 'the latest snapshot'}. A wider deviation pulls a probability toward even.
              </p>
            ) : null}
          </section>
            ) : null
          }
        />
        </>
      )}
    </article>
  )
}
