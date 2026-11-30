import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { TryForecastsLive } from '@/components/try-forecasts-live'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { count, fixed, pct } from '@/lib/forecasts/public'
import { BAKED_UPCOMING_PATH, loadServiceSnapshot } from '@/lib/forecasts/service-snapshot'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Try the forecast API',
  description: 'What the forecast service answers, from its public snapshot. Model probabilities only. Not betting advice.',
  path: '/try-it-live',
  indexable: false,
})

const OUTCOME: Record<string, string> = { side_a: 'Side A', side_b: 'Side B', draw: 'Draw' }

export default async function TryItLivePage() {
  if (!forecastsPublic()) notFound()
  const snapshot = await loadServiceSnapshot()
  return (
    <article>
      <p className="kicker">Forecasts · the API</p>
      <h1 className="page-title">Try it live</h1>
      <ForecastDisclaimer />
      <ForecastLinks current="/try-it-live" />
      <div className="prose">
        <p>
          The forecast service is a small read-only API. Its <code>/forecasts/upcoming</code> route returns locked model
          probabilities, the disclaimer and a BeGambleAware link. It is not hosted yet, so the button below reads the same
          answer from a snapshot baked into this site when it was built.
        </p>
        <p>
          <strong>The rows are the service’s test fixture.</strong> “chess-p01” and the other names are placeholders, not
          real players, and the scores below are from that synthetic test set. Real locked forecasts are on the{' '}
          <Link href="/predictions">forecasts page</Link>.
        </p>
        <p className="meta">
          Snapshot generated {formatUkDateTime(snapshot.generatedAt)}. Publication: {snapshot.publication}.
        </p>
      </div>
      <TryForecastsLive endpoint={process.env.NEXT_PUBLIC_FORECAST_API ?? ''} baked={BAKED_UPCOMING_PATH} />
      <section className="forecast-section">
        <h2>Upcoming rows in the snapshot</h2>
        <div className="scroll-x">
          <table className="stat-table">
            <thead>
              <tr>
                <th scope="col">Match</th>
                <th scope="col">Starts</th>
                <th scope="col">Sides</th>
                <th scope="col">Model probability</th>
                <th scope="col">Model</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.upcoming.map((row) => (
                <tr key={row.matchId}>
                  <th scope="row">
                    {row.sport} {row.matchId}
                  </th>
                  <td>{formatUkDate(row.startsAt)}</td>
                  <td>
                    {row.sideA} v {row.sideB}
                  </td>
                  <td>
                    {row.outcomes.map((outcome) => (
                      <div key={outcome.id}>
                        {OUTCOME[outcome.id] ?? outcome.id} {pct(outcome.probability)}
                      </div>
                    ))}
                  </td>
                  <td>
                    {row.modelName} v{row.modelVersion}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="forecast-section">
        <h2>Scored rows in the test fixture</h2>
        <div className="scroll-x">
          <table className="stat-table">
            <caption>Synthetic held-out windows. Not real matches, and not the backtest on the technical page.</caption>
            <thead>
              <tr>
                <th scope="col">Sport</th>
                <th scope="col" className="num">
                  Scored
                </th>
                <th scope="col" className="num">
                  Accuracy
                </th>
                <th scope="col" className="num">
                  Brier
                </th>
                <th scope="col" className="num">
                  Log loss
                </th>
              </tr>
            </thead>
            <tbody>
              {snapshot.calibration.map((row) => (
                <tr key={row.sport}>
                  <th scope="row">{row.sport}</th>
                  <td className="num">{count(row.counted)}</td>
                  <td className="num">{fixed(row.accuracy)}</td>
                  <td className="num">{fixed(row.brier)}</td>
                  <td className="num">{fixed(row.logLoss)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </article>
  )
}
