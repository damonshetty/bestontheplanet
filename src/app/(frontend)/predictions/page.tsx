import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { ForecastResults } from '@/components/forecast-results'
import { ForecastSummary } from '@/components/forecast-summary'
import { DraftFlag } from '@/components/shell'
import { formatUkDate } from '@/lib/format'
import { toResultRows, unscoredDrawIds, type LockedForecast } from '@/lib/forecasts/results-table'
import { loadTestDrawRecords } from '@/lib/forecasts/unscored-draws'
import { FORECASTS, count, fixed, pct } from '@/lib/forecasts/public'
import { trackCopy } from '@/lib/forecasts/track-copy'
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
  const { locked, models, walkForward020, checked } = FORECASTS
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
      evaluation: row.evaluation
        ? { correct: row.evaluation.correct, logLoss: row.evaluation.logLoss, brier: row.evaluation.brier }
        : null,
    }),
  )
  const drawnIds = unscoredDrawIds(forecasts, loadTestDrawRecords())
  const rows = toResultRows(forecasts, drawnIds)
  const cricket = walkForward020.cricket
  const coin = cricket.baselines.find((row) => row.name === 'Coin flip')
  const chessChampion = models.find((model) => model.sport === 'chess' && model.role === 'champion')
  const copy = trackCopy(
    locked,
    drawnIds,
    chessChampion ? { id: chessChampion.id, promotedAt: chessChampion.promotedAt } : null,
  )
  return (
    <article>
      <p className="kicker">Forecasts · model probabilities</p>
      <h1 className="page-title">Forecasts and track record</h1>
      <DraftFlag status="draft" />
      <ForecastDisclaimer />
      <ForecastLinks current="/predictions" />
      <div className="prose">
        <p>
          Each row below is a probability the model wrote down before the match started. It is stored with the time it was
          locked and it is not edited afterwards. A later model can add its own row beside an old one. It cannot change
          the old one.
        </p>
        <p>{copy.inventory}</p>
        {copy.sources ? <p>{copy.sources}</p> : null}
      </div>

      <section className="forecast-section" id="track-record">
        <h2>Track record</h2>
        <div className="prose">
          <p>
            <strong>
              {count(copy.locked)} locked, {count(copy.scored)} scored.
            </strong>{' '}
            A cricket forecast is scored with Brier and log loss when a local run of the scoring job reads its result from
            Cricsheet. The forecast file was last written on {formatUkDate(checked.trackUpdatedAt)}.
            {copy.scored > 0 ? (
              <>
                {' '}
                The two sections below keep who was picked apart from how sure the model was. {copy.months} {copy.draws}{' '}
                A match with no result on the track is left unscored.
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
          {copy.chess ? <p>{copy.chess}</p> : null}
        </div>
      </section>

      <ForecastSummary rows={rows} />

      <section className="forecast-section" id="locked">
        <h2>Locked forecasts</h2>
        <ForecastResults rows={rows} />
      </section>

      <section className="forecast-section prose">
        <h2>How to read a row</h2>
        <p>
          A probability of 55% means the model expects that side to win about 55 times in 100 matches like this one. It
          does not mean the side will win. Over many rows, a fair model’s 55% calls should come off about 55% of the time.
          The calibration bins in How good the confidence was are that check.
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
