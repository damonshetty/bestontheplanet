import Link from 'next/link'

import { ChessEngineNote } from '@/components/chess-engine-note'
import { ForecastChallengers } from '@/components/forecast-challengers'
import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { ForecastResults } from '@/components/forecast-results'
import { ForecastSummary } from '@/components/forecast-summary'
import { DraftFlag } from '@/components/shell'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { CHALLENGERS } from '@/lib/forecasts/challengers'
import { forecastResultRows, lockedForecasts, sportForecastPath, type ForecastSport } from '@/lib/forecasts/locked-rows'
import { FORECASTS, count, fixed, pct } from '@/lib/forecasts/public'
import {
  checkedOnText,
  isUnscoredDraw,
  startMonthScoreText,
  unscoredScoreText,
} from '@/lib/forecasts/results-table'

const COPY = {
  cricket: {
    kicker: 'Forecasts · cricket',
    title: 'Cricket forecasts and track record',
    other: 'chess' as const,
    otherLabel: 'Chess forecasts',
    rankingHref: '/cricket',
    rankingLabel: 'cricket',
  },
  chess: {
    kicker: 'Forecasts · chess',
    title: 'Chess forecasts and track record',
    other: 'cricket' as const,
    otherLabel: 'Cricket forecasts',
    rankingHref: '/chess',
    rankingLabel: 'chess',
  },
} as const

/** One sport’s locked forecasts, scores, backtests and challengers. */
export function ForecastSportPage({ sport }: { sport: ForecastSport }) {
  const copy = COPY[sport]
  const locked = lockedForecasts(sport)
  const rows = forecastResultRows(sport)
  const scored = locked.filter((row) => row.evaluation != null).length
  const lockedOn = [...new Set(locked.map((row) => row.lockedAt))]
  const modelsUsed = [...new Set(locked.map((row) => row.model))]
  const champion = FORECASTS.models.find((model) => model.sport === sport && model.role === 'champion')
  const cricketChecked = sport === 'cricket' ? checkedOnText(locked.map((row) => row.fixtureCheckedOn)) : ''
  const draws = rows.filter(isUnscoredDraw).length
  const first = locked[0]
  const last = locked[locked.length - 1]
  const monthScores = startMonthScoreText(locked.map((row) => ({ startsAt: row.startsAt, scored: row.evaluation != null })))
  const cricket = FORECASTS.walkForward020.cricket
  const cricketCoin = cricket.baselines.find((row) => row.name === 'Coin flip')
  const chessHeldOut = FORECASTS.chessDatesRerun.heldOut
  const track = FORECASTS.trackRecord.cricket

  return (
    <article>
      <p className="kicker">{copy.kicker}</p>
      <h1 className="page-title">{copy.title}</h1>
      <DraftFlag status="draft" />
      <ForecastDisclaimer />
      <ForecastLinks current={sportForecastPath(sport)} />
      <p className="prose">
        This page is {sport} only. The other sport is on <Link href={sportForecastPath(copy.other)}>{copy.otherLabel}</Link>.
        Both sports are listed on the <Link href="/predictions">forecasts hub</Link>.
      </p>
      <ForecastSummary rows={rows} sport={sport} />
      <ForecastChallengers report={CHALLENGERS} sport={sport} />
      <div className="prose">
        <p>
          Each row below is a probability the model wrote down before the {sport === 'chess' ? 'game' : 'match'} started.
          It is stored with the time it was locked and it is not edited afterwards. A later model can add its own row
          beside an old one. It cannot change the old one.
        </p>
        <p>
          There are {count(locked.length)} locked {sport} forecasts, from {first ? formatUkDate(first.startsAt) : '—'} to{' '}
          {last ? formatUkDate(last.startsAt) : '—'}. They were locked{' '}
          {lockedOn.length === 1 ? `at ${formatUkDateTime(lockedOn[0])}` : `at ${lockedOn.length} different times`} by{' '}
          {modelsUsed.join(', ') || '—'}.
          {champion ? ` New locks use champion ${champion.id}. Earlier rows keep the model that wrote them.` : ''}
          {cricketChecked
            ? ` Cricket fixtures come from the English Wikipedia article on international cricket in 2026–27 (CC BY-SA 4.0), checked on ${cricketChecked}.`
            : ''}
          {sport === 'chess' && locked.length > 0 ? ' Chess fixtures are locked from their own sources.' : ''}
        </p>
      </div>

      <section className="forecast-section" id="track-record">
        <h2>Track record</h2>
        <div className="prose">
          <p>
            <strong>
              {count(locked.length)} locked, {count(scored)} scored.
            </strong>{' '}
            A forecast is scored with Brier and log loss when a local run of the scoring job reads its result.{' '}
            The forecast file was last written on {formatUkDate(FORECASTS.checked.trackUpdatedAt)}.
            {sport === 'cricket' && track && track.n > 0 ? (
              <>
                {' '}
                Picking winners, above, is how often the favourite won. How well-judged the confidence was, also above,
                is whether the stated probabilities matched that. They use the same scored rows. {monthScores}{' '}
                {unscoredScoreText(locked.length, scored, draws)}
              </>
            ) : scored > 0 ? (
              <>
                {' '}
                Picking winners, above, is how often the favourite won. How well-judged the confidence was, also above,
                is whether the stated probabilities matched that. They use the same scored rows. {monthScores}
              </>
            ) : (
              <>
                {' '}
                No result has been scored against these rows yet, so there is no hit rate to show, and none is estimated
                here.
              </>
            )}
          </p>
          {sport === 'cricket' ? (
            <p>
              What the same cricket model scored on past matches is in the{' '}
              <Link href="/methodology/backtests">backtest write-up</Link>: {count(cricket.engine.counted)} matches from{' '}
              {formatUkDate(cricket.sample.from)} to {formatUkDate(cricket.sample.to)}. The favourite won{' '}
              {pct(cricket.engine.accuracy)} of the time. Log loss was {fixed(cricket.engine.logLoss)}. A 50/50 forecast on
              that study scores {fixed(cricketCoin?.logLoss ?? null)}. The{' '}
              <Link href="/methodology/backtests#calibration">calibration charts</Link> are there too.
            </p>
          ) : (
            <p>
              What the same chess model scored on past games is in the historical backtests above and on the{' '}
              <Link href="/methodology/backtests">backtest write-up</Link>: {count(chessHeldOut.engine.counted)} held-out
              games from {formatUkDate(FORECASTS.chessDatesRerun.split.heldOutFrom)} to{' '}
              {formatUkDate(FORECASTS.chessDatesRerun.split.heldOutTo)}. The favourite won{' '}
              {pct(chessHeldOut.engine.accuracy)} of the time. Log loss was {fixed(chessHeldOut.engine.logLoss)}. A
              three-way coin on that study scores {fixed(chessHeldOut.coinFlip.logLoss)}.
            </p>
          )}
          {champion ? (
            <p>
              {sport === 'chess' ? 'Chess' : 'Cricket'} forecasts use {champion.id} from{' '}
              {formatUkDate(champion.promotedAt ?? '')}.{' '}
              {locked.length === 0
                ? `No ${sport} ${sport === 'chess' ? 'game' : 'match'} has been locked yet.`
                : `${count(locked.length)} ${sport} ${
                    locked.length === 1 ? (sport === 'chess' ? 'game is' : 'match is') : sport === 'chess' ? 'games are' : 'matches are'
                  } locked. ${
                    scored === 0 ? 'None of them has been scored.' : `${count(scored)} of them have been scored.`
                  }`}
            </p>
          ) : null}
        </div>
      </section>

      <section className="forecast-section" id="locked">
        <h2>Locked forecasts</h2>
        <ForecastResults rows={rows} sport={sport} />
        {sport === 'chess' ? <ChessEngineNote /> : null}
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
          <Link href={copy.rankingHref}>{copy.rankingLabel}</Link> page. See also{' '}
          <Link href={sportForecastPath(copy.other)}>{copy.otherLabel}</Link> and the{' '}
          <Link href="/predictions">forecasts hub</Link>.
        </p>
      </section>
    </article>
  )
}
