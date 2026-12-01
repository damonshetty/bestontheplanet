import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { TryForecastsLive } from '@/components/try-forecasts-live'
import { forecastApiBase } from '@/lib/forecasts/api-flag'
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
const FORMAT: Record<string, string> = { test: 'Test', odi: 'ODI', t20: 'T20I' }

export default async function TryItLivePage() {
  if (!forecastsPublic()) notFound()
  const snapshot = await loadServiceSnapshot()
  const endpoint = forecastApiBase()
  return (
    <article>
      <p className="kicker">Forecasts · the API</p>
      <h1 className="page-title">Try it live</h1>
      <ForecastDisclaimer />
      <ForecastLinks current="/try-it-live" />
      <div className="prose">
        <p>
          The forecast service is a small read-only API. Its <code>/forecasts/upcoming</code> route returns the same{' '}
          {count(snapshot.upcoming.length)} locked model probabilities as the <Link href="/predictions">forecasts page</Link>,
          the disclaimer and a BeGambleAware link.
        </p>
        <p>
          {endpoint
            ? 'The button calls the hosted forecast API.'
            : 'The button reads a snapshot baked into this site. The hosted API stays off until a build sets BOTP_FORECAST_API to on and an https address.'}
        </p>
        <p className="meta">
          Snapshot generated {formatUkDateTime(snapshot.generatedAt)}. Publication: {snapshot.publication}.
        </p>
      </div>
      <TryForecastsLive endpoint={endpoint} baked={BAKED_UPCOMING_PATH} />
      <section className="forecast-section">
        <h2>Locked forecasts</h2>
        <div className="scroll-x">
          <table className="stat-table">
            <thead>
              <tr>
                <th scope="col">Starts (UK date)</th>
                <th scope="col">Match</th>
                <th scope="col">Format</th>
                <th scope="col">Model probability</th>
                <th scope="col">Model</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.upcoming.map((row) => (
                <tr key={row.matchId}>
                  <td>{formatUkDate(row.startsAt)}</td>
                  <th scope="row">
                    {row.fixture ?? `${row.sideA} v ${row.sideB}`}
                    {row.venue ? <div className="meta">{row.venue}</div> : null}
                  </th>
                  <td>{row.format ? (FORMAT[row.format] ?? row.format) : '—'}</td>
                  <td>
                    {row.outcomes.map((outcome) => (
                      <div key={outcome.id}>
                        {OUTCOME[outcome.id] ?? outcome.id} {pct(outcome.probability)}
                      </div>
                    ))}
                  </td>
                  <td>{row.modelVersion}</td>
                  <td>
                    {row.status === 'scored'
                      ? row.correct
                        ? 'Scored: favourite was right'
                        : 'Scored: favourite missed'
                      : 'Not scored yet'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="forecast-section">
        <h2>Scored track record</h2>
        <div className="scroll-x">
          <table className="stat-table">
            <caption>The scored locked rows. The longer backtest is on the technical page.</caption>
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
