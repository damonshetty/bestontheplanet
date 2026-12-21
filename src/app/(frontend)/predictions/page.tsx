import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { DraftFlag } from '@/components/shell'
import { formatUkDate } from '@/lib/format'
import { lockedForecasts } from '@/lib/forecasts/locked-rows'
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
  const cricketLocked = lockedForecasts('cricket')
  const chessLocked = lockedForecasts('chess')
  const cricketScored = cricketLocked.filter((row) => row.evaluation != null).length
  const chessScored = chessLocked.filter((row) => row.evaluation != null).length
  const cricket = FORECASTS.walkForward020.cricket
  const cricketCoin = cricket.baselines.find((row) => row.name === 'Coin flip')
  const chessHeldOut = FORECASTS.chessDatesRerun.heldOut
  const cricketChampion = FORECASTS.models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  const chessChampion = FORECASTS.models.find((model) => model.sport === 'chess' && model.role === 'champion')

  return (
    <article>
      <p className="kicker">Forecasts · model probabilities</p>
      <h1 className="page-title">Forecasts and track record</h1>
      <DraftFlag status="draft" />
      <ForecastDisclaimer />
      <ForecastLinks current="/predictions" />
      <div className="prose">
        <p>
          Cricket and chess each have their own forecast page. Each row on those pages is a probability the model wrote
          down before the match started. It is stored with the time it was locked and it is not edited afterwards.
        </p>
        <p>
          There are {count(FORECASTS.locked.length)} locked forecasts in all: {count(cricketLocked.length)} cricket and{' '}
          {count(chessLocked.length)} chess. The forecast file was last written on{' '}
          {formatUkDate(FORECASTS.checked.trackUpdatedAt)}.
        </p>
      </div>

      <section className="forecast-section" id="sports">
        <h2>Choose a sport</h2>
        <ul className="forecast-hub">
          <li>
            <Link href="/predictions/cricket">
              <strong>Cricket forecasts</strong>
            </Link>
            <p>
              {count(cricketLocked.length)} locked, {count(cricketScored)} scored.
              {cricketChampion ? ` Champion ${cricketChampion.id}.` : ''} Past matches:{' '}
              {count(cricket.engine.counted)} from {formatUkDate(cricket.sample.from)} to{' '}
              {formatUkDate(cricket.sample.to)}. The favourite won {pct(cricket.engine.accuracy)}. Log loss{' '}
              {fixed(cricket.engine.logLoss)}. A 50/50 forecast on that study scores {fixed(cricketCoin?.logLoss ?? null)}.
            </p>
          </li>
          <li>
            <Link href="/predictions/chess">
              <strong>Chess forecasts</strong>
            </Link>
            <p>
              {count(chessLocked.length)} locked, {count(chessScored)} scored.
              {chessChampion ? ` Champion ${chessChampion.id}.` : ''} Held-out games:{' '}
              {count(chessHeldOut.engine.counted)} from {formatUkDate(FORECASTS.chessDatesRerun.split.heldOutFrom)} to{' '}
              {formatUkDate(FORECASTS.chessDatesRerun.split.heldOutTo)}. The favourite won{' '}
              {pct(chessHeldOut.engine.accuracy)}. Log loss {fixed(chessHeldOut.engine.logLoss)}. A three-way coin on that
              study scores {fixed(chessHeldOut.coinFlip.logLoss)}.
            </p>
          </li>
        </ul>
      </section>

      <section className="forecast-section prose">
        <h2>How to read a forecast</h2>
        <p>
          A probability of 55% means the model expects that side to win about 55 times in 100 matches like this one. It
          does not mean the side will win. Over many rows, a fair model’s 55% calls should come off about 55% of the time;
          that is what calibration checks.
        </p>
        <p>
          Open <Link href="/predictions/cricket">cricket forecasts</Link> or{' '}
          <Link href="/predictions/chess">chess forecasts</Link> for the locked tables, the track record, the historical
          backtests and the challenger scores. The method is on{' '}
          <Link href="/methodology/forecasting">how forecasts are made</Link>. Versions and parameters are on the{' '}
          <Link href="/predictions/model-card">model card</Link>. The rankings themselves are on the{' '}
          <Link href="/cricket">cricket</Link> and <Link href="/chess">chess</Link> pages.
        </p>
      </section>
    </article>
  )
}
