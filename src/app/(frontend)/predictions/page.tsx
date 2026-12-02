import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastChallengers } from '@/components/forecast-challengers'
import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { ForecastResults } from '@/components/forecast-results'
import { ForecastSummary } from '@/components/forecast-summary'
import { DraftFlag } from '@/components/shell'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { toResultRows, unscoredDrawIds, type LockedForecast } from '@/lib/forecasts/results-table'
import { loadTestDrawRecords } from '@/lib/forecasts/unscored-draws'
import { CHALLENGERS } from '@/lib/forecasts/challengers'
import { FORECASTS, count, fixed, pct } from '@/lib/forecasts/public'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Forecasts and track record',
  description: 'Model probabilities locked before each match, and how the forecasts are scored. For demonstration only.',
  path: '/predictions',
  indexable: false,
})

export default function PredictionsPage() {
  if (!forecastsPublic()) notFound()
  const { locked, scored, models, walkForward020, checked, trackRecord } = FORECASTS
  const forecasts = locked.map(
    (row): LockedForecast => ({
      id: row.id,
      sport: row.sport,
      fixture: row.fixture,
      event: row.event,
      format: row.format,
      venue: row.venue,
      startsAt: row.startsAt,
      modelVersion: row.modelVersion,
      probabilities: row.probabilities,
      evaluation: row.evaluation ? { correct: row.evaluation.correct, logLoss: row.evaluation.logLoss } : null,
    }),
  )
  const rows = toResultRows(forecasts, unscoredDrawIds(forecasts, loadTestDrawRecords()))
  const cricket = walkForward020.cricket
  const coin = cricket.baselines.find((row) => row.name === 'Coin flip')
  const lockedOn = [...new Set(locked.map((row) => row.lockedAt))]
  const models020 = [...new Set(locked.map((row) => row.model))]
  const chessChampion = models.find((model) => model.sport === 'chess' && model.role === 'champion')
  const first = locked[0]
  const last = locked[locked.length - 1]
  return (
    <article>
      <p className="kicker">Forecasts · model probabilities</p>
      <h1 className="page-title">Forecasts and track record</h1>
      <DraftFlag status="draft" />
      <ForecastDisclaimer />
      <ForecastLinks current="/predictions" />
      <ForecastSummary rows={rows} />
      <ForecastChallengers report={CHALLENGERS} />
      <div className="prose">
        <p>
          Each row below is a probability the model wrote down before the match started. It is stored with the time it was
          locked and it is not edited afterwards. A later model can add its own row beside an old one. It cannot change
          the old one.
        </p>
        <p>
          There are {count(locked.length)} locked forecasts, all men’s international cricket, from{' '}
          {first ? formatUkDate(first.startsAt) : '—'} to {last ? formatUkDate(last.startsAt) : '—'}. They were locked{' '}
          {lockedOn.length === 1 ? `at ${formatUkDateTime(lockedOn[0])}` : `at ${lockedOn.length} different times`} by{' '}
          {models020.join(', ')}. The fixtures come from the English Wikipedia article on international cricket in 2026–27
          (CC BY-SA 4.0), checked on 25 Oct and 30 Nov 2026.
        </p>
      </div>

      <section className="forecast-section" id="track-record">
        <h2>Track record</h2>
        <div className="prose">
          <p>
            <strong>
              {count(locked.length)} locked, {count(scored)} scored.
            </strong>{' '}
            A forecast is scored with Brier and log loss when a local run of the scoring job reads its result from
            Cricsheet. The forecast file was last written on {formatUkDate(checked.trackUpdatedAt)}.
            {trackRecord.cricket && trackRecord.cricket.n > 0 ? (
              <>
                {' '}
                On the {count(trackRecord.cricket.n)} scored rows, the favourite won{' '}
                {count(trackRecord.favouritesWon)} times (accuracy {pct(trackRecord.cricket.accuracy)}). Brier is{' '}
                {fixed(trackRecord.cricket.brier)} and log loss is {fixed(trackRecord.cricket.logLoss)}. Nine of the
                original 26 October locks are still unscored: five Afghanistan matches are withheld by Cricsheet, two
                Tests were drawn (this model does not score a draw), and two New Zealand v India matches were not in the
                1 Dec 2026 Cricsheet file. No result was invented for them. The December fixtures have not been scored
                yet.
              </>
            ) : (
              <>
                {' '}
                No result has been scored against these rows yet, so there is no hit rate to show, and none is estimated
                here.
              </>
            )}
          </p>
          <p>
            What the same cricket model scored on past matches is in the{' '}
            <Link href="/methodology/backtests">backtest write-up</Link>: {count(cricket.engine.counted)} matches from{' '}
            {formatUkDate(cricket.sample.from)} to {formatUkDate(cricket.sample.to)}, log loss {fixed(cricket.engine.logLoss)}{' '}
            against {fixed(coin?.logLoss ?? null)} for a coin flip, and accuracy {pct(cricket.engine.accuracy)}. The{' '}
            <Link href="/methodology/backtests#calibration">calibration charts</Link> are there too.
          </p>
          {chessChampion ? (
            <p>
              Chess forecasts use {chessChampion.id} from {formatUkDate(chessChampion.promotedAt ?? '')}. No chess game has
              been locked yet. On 1 Dec 2026 the next elite classical round-robins on Lichess and Wikipedia were checked;
              none that starts within about four weeks had a confirmed full player list before round 1, so no pairing was
              pre-registered.
            </p>
          ) : null}
        </div>
      </section>

      <section className="forecast-section" id="locked">
        <h2>Locked forecasts</h2>
        <ForecastResults rows={rows} />
      </section>

      <section className="forecast-section prose">
        <h2>How to read a row</h2>
        <p>
          A probability of 55% means the model expects that side to win about 55 times in 100 matches like this one. It
          does not mean the side will win. Over many rows, a fair model’s 55% calls should come off about 55% of the time;
          that is what calibration checks.
        </p>
        <p>
          The method is on <Link href="/methodology/forecasting">how forecasts are made</Link>. Versions and parameters are
          on the <Link href="/predictions/model-card">model card</Link>. The rankings themselves are on the{' '}
          <Link href="/cricket">cricket</Link> and <Link href="/chess">chess</Link> pages.
        </p>
      </section>
    </article>
  )
}
