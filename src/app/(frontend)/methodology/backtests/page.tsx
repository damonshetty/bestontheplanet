import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { CalibrationChart } from '@/components/forecast-charts'
import { ScoreTable, type ScoreRow } from '@/components/forecast-tables'
import { formatUkDate } from '@/lib/format'
import { FORECASTS, count, fixed, pct } from '@/lib/forecasts/public'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Forecast backtests: the technical write-up',
  description:
    'Data, licences, the walk-forward split, the Elo and Glicko-2 model, accuracy, Brier and log loss against baselines, and calibration.',
  path: '/methodology/backtests',
})

function monthName(month: string): string {
  const [year, m] = month.split('-').map(Number)
  return new Date(Date.UTC(year, m - 1, 15)).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

type Score = { name: string; counted: number; accuracy: number | null; brier: number | null; logLoss: number | null }

const BASELINE_LABEL: Record<string, string> = {
  'Higher engine rating': 'Pick the higher site rating (all-or-nothing)',
  'Rating-only logistic': 'Rating only, no form blend or deviation',
  'Coin flip': 'Coin flip (uniform)',
  'Home advantage, all matches': 'Home-win rate, all matches',
  'Home advantage, home matches only': 'Home-win rate, home matches only',
  'Higher FIDE rating': 'Pick the higher FIDE rating (all-or-nothing)',
  'FIDE logistic': 'FIDE rating, same draw term',
  'Draw-rate': 'Past White / draw / Black shares',
}

function rows(engine: Score, baselines: Score[], engineLabel: string): ScoreRow[] {
  return [
    { label: engineLabel, counted: engine.counted, accuracy: engine.accuracy, brier: engine.brier, logLoss: engine.logLoss, strong: true },
    ...baselines.map((row) => ({
      label: BASELINE_LABEL[row.name] ?? row.name,
      counted: row.counted,
      accuracy: row.accuracy,
      brier: row.brier,
      logLoss: row.logLoss,
    })),
  ]
}

function scoreRow(label: string, score: Score, strong = false): ScoreRow {
  return { label, counted: score.counted, accuracy: score.accuracy, brier: score.brier, logLoss: score.logLoss, strong }
}

export default function BacktestsPage() {
  if (!forecastsPublic()) notFound()
  const { walkForward020: wf, study030, study031, models, locked, scored, checked, fide, chessDatesRerun, trackRecord } = FORECASTS
  const cricket = wf.cricket
  const chess = wf.chess
  const cricketCoin = cricket.baselines.find((row) => row.name === 'Coin flip')
  const chessCoin = chess.baselines.find((row) => row.name === 'Coin flip')
  const chessChampion = models.find((model) => model.sport === 'chess' && model.role === 'champion')
  const cricketChampion = models.find((model) => model.sport === 'cricket' && model.role === 'champion')
  const chessFit = study030.chess.frozenFit as { whiteElo?: number; nu0?: number; nuSlope?: number; matchesUsed?: number } | null
  const cricket030Fit = study030.cricket.frozenFit as { homeElo?: number; testNu?: number; matchesUsed?: number } | null
  const cricket031Fit = study031.cricketFrozenFit as {
    homeByFormat?: { test: number; odi: number; t20: number }
    testDrawP0?: number
    matchesUsed?: number
  } | null
  const excluded = Object.entries(cricket.sample.excluded)
    .map(([reason, n]) => `${n} ${reason === 'draw' ? (n === 1 ? 'draw' : 'draws') : reason === 'tie' ? (n === 1 ? 'tie' : 'ties') : 'no-results'}`)
    .join(', ')
  const long = study031.longCricket

  return (
    <article>
      <p className="kicker">Method · forecasts · technical</p>
      <h1 className="page-title">Forecast backtests: the technical write-up</h1>
      <ForecastDisclaimer />
      <ForecastLinks current="/methodology/backtests" />

      <section className="forecast-section prose">
        <h2>In short</h2>
        <ul>
          <li>
            <strong>Cricket</strong>, {count(cricket.engine.counted)} men’s international matches: log loss{' '}
            {fixed(cricket.engine.logLoss)} against {fixed(cricketCoin?.logLoss ?? null)} for a coin flip, and the
            favourite won {pct(cricket.engine.accuracy)} of the time. Better than a coin, but not by much.
          </li>
          <li>
            <strong>Chess</strong>, elite classical games: the first model (0.2.0) scored log loss{' '}
            {fixed(study030.chess.v020HeldOut.logLoss)} on {count(study030.chess.v020HeldOut.counted)} held-out games, worse
            than a three-way coin ({fixed(chessDatesRerun.heldOut.coinFlip.logLoss)}), because it put too little on draws.
            After a re-run on {formatUkDate(chessDatesRerun.checkedOn)} on the corrected per-game dates, the current model
            (0.3.0) scored {fixed(chessDatesRerun.heldOut.engine.logLoss)} on{' '}
            {count(chessDatesRerun.heldOut.engine.counted)} held-out games, against{' '}
            {fixed(chessDatesRerun.heldOut.fideLogistic.logLoss)} for the FIDE logistic baseline. These figures replace
            the pre-fix ones from {formatUkDate(chessDatesRerun.previous.checkedOn)}, which were{' '}
            {fixed(chessDatesRerun.previous.heldOut.engine.logLoss)} on{' '}
            {count(chessDatesRerun.previous.heldOut.engine.counted)} games.
          </li>
          <li>
            <strong>Live track record:</strong> {count(locked.length)} cricket forecasts locked, {count(scored)} scored so far.
          </li>
        </ul>
        <p>
          Every figure on this page is copied from files in the project repository: the stored backtest reports, including
          the chess date re-run of {formatUkDate(chessDatesRerun.checkedOn)}, the locked-forecast file and the written
          study notes. The page itself does not compute scores. The 1 Dec 2026 chess numbers replace the pre-fix 0.3.0
          figures from 1 Nov 2026. Scores are shown to three decimal places.
        </p>
      </section>

      <section className="forecast-section prose" id="data">
        <h2>Data sources and licences</h2>
        <ul>
          <li>
            <strong>Cricket: Cricsheet</strong>, men’s Test, ODI and T20 international match files.{' '}
            <a href="https://cricsheet.org/" rel="noopener">
              cricsheet.org
            </a>
            . {cricket.sample.licence.replace(/\.$/, '')}. Some Afghanistan matches are withheld by Cricsheet and are absent.
          </li>
          <li>
            <strong>Chess: Lichess broadcasts</strong>, classical games from named elite events where both players are rated
            2500 or more. Lichess data is CC0 (public domain).{' '}
            <a href="https://lichess.org/api" rel="noopener">
              lichess.org/api
            </a>
            .
          </li>
          <li>
            <strong>{fide.body}</strong>, {monthName(fide.listMonth)}, published{' '}
            {formatUkDate(fide.publishedOn)} ({count(fide.activePlayers)} active players).{' '}
            <a href={fide.sourcePage} rel="noopener">
              ratings.fide.com
            </a>
            . Used for the official rank beside the chess ranking and as a comparison baseline here. It is not a training
            input to the forecast.
          </li>
        </ul>
        <p>No prices from gambling companies were used anywhere.</p>
      </section>

      <section className="forecast-section prose" id="sample">
        <h2>Sample sizes and dates</h2>
        <ul>
          <li>
            Cricket: {count(cricket.sample.records)} matches stored, {count(cricket.sample.scoreable)} with a winner,{' '}
            {count(cricket.sample.people)} teams, {formatUkDate(cricket.sample.from)} to {formatUkDate(cricket.sample.to)}.
            Left out of the scores: {excluded}. Checked {formatUkDate(cricket.sample.checkedOn)}.
          </li>
          <li>
            Chess: {count(chess.sample.records)} games, {count(chess.sample.people)} players,{' '}
            {formatUkDate(chess.sample.from)} to {formatUkDate(chess.sample.to)}. Dates were corrected on{' '}
            {formatUkDate(checked.chessDatesFixedOn)} and the 0.3.0 backtest was re-run on{' '}
            {formatUkDate(chessDatesRerun.checkedOn)}.
          </li>
          <li>
            Long cricket window: {count(long.sample.records)} matches, {count(long.sample.scoreable)} with a winner,{' '}
            {formatUkDate(long.sample.from)} to {formatUkDate(long.sample.to)}. Checked {formatUkDate(long.checkedOn)}.
          </li>
        </ul>
      </section>

      <section className="forecast-section prose" id="method">
        <h2>The walk-forward method</h2>
        <p>
          Matches are replayed in date order. Before each match date the model writes its forecast using only results from
          earlier dates; then that day’s results are allowed to move the ratings. Games on the same date do not inform one
          another. This is how the model would have done had it been run on the day, with no peeking at later results.
        </p>
        <p>
          To pick parameters honestly, the distinct match dates are split: the first three quarters are training, the last
          quarter is held out. Parameters are chosen on training dates only and then scored once on the held-out dates.
        </p>
        <div className="scroll-x">
          <table className="stat-table">
            <caption>Train and held-out split</caption>
            <thead>
              <tr>
                <th scope="col">Study</th>
                <th scope="col">Training dates</th>
                <th scope="col">Held-out dates</th>
                <th scope="col" className="num">
                  Held-out matches
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Cricket 0.2.0 retune', cricket.retune, cricket.retune.defaultHeldOut.counted],
                ['Chess 0.2.0 retune', chess.retune, chess.retune.defaultHeldOut.counted],
                ['Cricket 0.3.0 comparison', study030.cricket.split, study030.cricket.v030HeldOut.counted],
                ['Chess 0.3.0 comparison (pre-fix)', study030.chess.split, study030.chess.v030HeldOut.counted],
                ['Chess 0.3.0, dates re-run', chessDatesRerun.split, chessDatesRerun.heldOut.engine.counted],
              ].map(([label, split, n]) => {
                const s = split as typeof cricket.retune
                return (
                  <tr key={label as string}>
                    <th scope="row">{label as string}</th>
                    <td>
                      {count(s.trainDates)} dates, {formatUkDate(s.trainFrom)} to {formatUkDate(s.trainTo)}
                    </td>
                    <td>
                      {count(s.heldOutDates)} dates, {formatUkDate(s.heldOutFrom)} to {formatUkDate(s.heldOutTo)}
                    </td>
                    <td className="num">{count(n as number)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="forecast-section prose" id="model">
        <h2>The model: Elo with Glicko-2 uncertainty</h2>
        <p>
          Each side has an Elo rating. The expected score is 1 / (1 + 10^((opponent − own) / 400)). After a result the
          rating moves by K times the surprise. Alongside it, a Glicko-2 rating deviation tracks how sure the model is; a
          side that has not played for a while gets a wider deviation, and a wide deviation pulls the probability toward
          even.
        </p>
        {cricketChampion ? (
          <ul>
            <li>
              K {cricketChampion.elo.kFactor}, scale {cricketChampion.elo.scale}, starting rating{' '}
              {count(cricketChampion.elo.initial)}, a {cricketChampion.windowMonths}-month window, and a half-life of{' '}
              {cricketChampion.halfLifeMonths} months: a result that old counts half as much as one from today.
            </li>
            <li>
              Deviation starts at {cricketChampion.deviation.initial}, τ {cricketChampion.deviation.tau}, one rating period
              per {cricketChampion.deviation.ratingPeriodDays} days.
            </li>
            <li>
              Cricket ({cricketChampion.id}): one team rating with format weights Test 1, ODI 0.75, T20 0.55. No home term
              and no draw.
              {cricket030Fit
                ? ` The 0.3.0 study fitted a home offset of +${cricket030Fit.homeElo} Elo and a Test draw ν of ${cricket030Fit.testNu}.`
                : ''}
              {cricket031Fit?.homeByFormat
                ? ` The 0.3.1 study fitted separate home offsets: Test +${cricket031Fit.homeByFormat.test}, ODI +${cricket031Fit.homeByFormat.odi}, T20 +${cricket031Fit.homeByFormat.t20}, with a Test draw probability of ${cricket031Fit.testDrawP0}.`
                : ''}{' '}
              Neither beat the simpler model on held-out dates, so neither is used.
            </li>
            <li>
              Chess draws use a Davidson term. The first model fixed ν at 0.55, which puts a draw at about 21.6% between equal
              players.
              {chessChampion && chessFit
                ? ` The current model (${chessChampion.id}) adds +${chessFit.whiteElo} Elo for White and lets the draw rate rise with rating level: ν = ${chessFit.nu0} + ${chessFit.nuSlope} × (average rating − 1500) / 400, fitted on ${count(chessFit.matchesUsed ?? 0)} earlier games.`
                : ''}
            </li>
          </ul>
        ) : null}
        <p>
          The full method, including the margin and form blend, is on{' '}
          <Link href="/methodology/forecasting">how forecasts are made</Link>.
        </p>
      </section>

      <section className="forecast-section prose" id="metrics">
        <h2>The three scores</h2>
        <ul>
          <li>
            <strong>Accuracy</strong>: how often the side with the single highest probability got the result. A tie at the
            top counts as a miss, so a coin flip scores 0 here.
          </li>
          <li>
            <strong>Brier score</strong>: the squared gap between the probabilities and what happened, summed across
            outcomes. 0 is perfect. A two-way coin scores 0.5 and a three-way coin 0.667. Lower is better.
          </li>
          <li>
            <strong>Log loss</strong>: minus the natural log of the probability given to what happened. It punishes
            confident misses hard. A two-way coin scores {fixed(cricketCoin?.logLoss ?? null)} and a three-way coin{' '}
            {fixed(chessCoin?.logLoss ?? null)}. Lower is better. This is the score used to promote a model.
          </li>
        </ul>
        <p>
          A baseline is a simple rule to beat. “All-or-nothing” baselines give the pick 100%, so one miss costs a huge log
          loss; they are shown for their hit rate.
        </p>
      </section>

      <section className="forecast-section" id="results">
        <h2>Results against baselines</h2>
        <ScoreTable
          caption={`Cricket, walk-forward over all ${count(cricket.engine.counted)} matches with a winner (${cricket.methodology})`}
          rows={rows(cricket.engine, cricket.baselines, `Model ${cricket.methodology}`)}
        />
        <ScoreTable
          caption={`Chess, walk-forward over all ${count(chess.engine.counted)} games (${chess.methodology}, retired)`}
          rows={rows(chess.engine, chess.baselines, `Model ${chess.methodology}`)}
        />
        <ScoreTable
          caption={`Chess 0.3.0, walk-forward over all ${count(chessDatesRerun.allGames.engine.counted)} games after the date fix (${formatUkDate(chessDatesRerun.checkedOn)})`}
          rows={[
            scoreRow('Model 0.3.0-draft, corrected dates', chessDatesRerun.allGames.engine, true),
            scoreRow('Three-way coin', chessDatesRerun.allGames.coinFlip),
            scoreRow('Past White / draw / Black shares', chessDatesRerun.allGames.drawRate),
            scoreRow('FIDE rating, same draw term', chessDatesRerun.allGames.fideLogistic),
            scoreRow('Model 0.3.0-draft, before the date fix', chessDatesRerun.previous.allGames.engine),
          ]}
        />
        <ScoreTable
          caption="Held-out dates only: the first model against the 0.3.0 version, frozen on training dates"
          rows={[
            scoreRow('Cricket 0.2.0', study030.cricket.v020HeldOut),
            scoreRow('Cricket 0.3.0', study030.cricket.v030HeldOut),
            scoreRow('Cricket 0.3.1 (level, gap and venue fit the same)', study031.cricketLevelHeldOut),
            scoreRow('Chess 0.2.0 (pre-fix study)', study030.chess.v020HeldOut),
            scoreRow('Chess 0.3.0, before the date fix', study030.chess.v030HeldOut),
            scoreRow('Chess 0.3.0, wider search grid (pre-fix)', study031.chessWideHeldOut),
            scoreRow('Chess 0.3.0, corrected dates (current)', chessDatesRerun.heldOut.engine, true),
            scoreRow('Three-way coin, same held-out games', chessDatesRerun.heldOut.coinFlip),
            scoreRow('Draw-rate baseline, corrected dates', chessDatesRerun.heldOut.drawRate),
            scoreRow('FIDE logistic, corrected dates', chessDatesRerun.heldOut.fideLogistic),
          ]}
        />
        <div className="prose">
          <p>
            Cricket: 0.3.0 changed held-out log loss by {fixed(-study030.cricket.heldOutGain, 4)} (worse), so cricket stays
            on 0.2.0. Chess: 0.3.0 improved it by {fixed(study030.chess.heldOutGain, 4)} on the pre-fix file, well over the
            0.01 bar, and was promoted. On the corrected dates the current model still beats a three-way coin (
            {fixed(chessDatesRerun.heldOut.engine.logLoss)} against {fixed(chessDatesRerun.heldOut.coinFlip.logLoss)}) and
            the FIDE logistic baseline ({fixed(chessDatesRerun.heldOut.fideLogistic.logLoss)}). The past-shares baseline (
            log loss {fixed(chessDatesRerun.heldOut.drawRate.logLoss)}) shows that much of the gain is pricing draws
            properly: elite classical chess is drawn more often than not.
          </p>
          <p>
            The K, half-life and form-weight grid (K {cricket.retune.grid?.kFactor.join(', ')}; half-life{' '}
            {cricket.retune.grid?.decayHalfLifeMonths.join(', ')} months; form weight{' '}
            {cricket.retune.grid?.recentWeightFactor.join(', ')}) moved held-out log loss by{' '}
            {fixed(cricket.retune.gain ?? null, 4)} in cricket and {fixed(chess.retune.gain ?? null, 4)} in chess. Both are under
            the 0.01 bar, so the published values stayed.
          </p>
          <p>
            Long cricket window, {count(long.v020.counted)} matches with a winner: 0.2.0 log loss {fixed(long.v020.logLoss)},
            accuracy {pct(long.v020.accuracy)}. 0.3.0 with draws scored {fixed(long.v030.logLoss)} on{' '}
            {count(long.v030.counted)} rows.
          </p>
        </div>
      </section>

      <section className="forecast-section" id="calibration">
        <h2>Calibration</h2>
        <p className="prose">
          A calibrated model’s 60% calls come off about 60% of the time. Each dot groups forecasts by the favourite’s
          probability; the dashed diagonal is perfect calibration. Charts are drawn from the stored bins.
        </p>
        <div className="chart-pair">
          <div>
            <h3>Cricket, {cricket.methodology} (current)</h3>
            <CalibrationChart buckets={cricket.calibration} />
          </div>
          <div>
            <h3>Chess, 0.3.0-draft (retired Elo)</h3>
            <CalibrationChart buckets={study030.chess.v030Calibration} />
          </div>
          <div>
            <h3>Chess, {chess.methodology} (retired)</h3>
            <CalibrationChart buckets={chess.calibration} />
          </div>
        </div>
        <div className="scroll-x">
          <table className="stat-table">
            <caption>The bins behind the charts</caption>
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Bin</th>
                <th scope="col" className="num">
                  n
                </th>
                <th scope="col" className="num">
                  Mean predicted
                </th>
                <th scope="col" className="num">
                  Happened
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Cricket 0.2.0', cricket.calibration],
                ['Chess 0.3.0', study030.chess.v030Calibration],
                ['Chess 0.2.0', chess.calibration],
              ].flatMap(([label, bins]) =>
                (bins as typeof cricket.calibration).map((bin) => (
                  <tr key={`${label}-${bin.label}`}>
                    <th scope="row">{label as string}</th>
                    <td>{bin.label}</td>
                    <td className="num">{count(bin.count)}</td>
                    <td className="num">{fixed(bin.meanPredicted)}</td>
                    <td className="num">{fixed(bin.observed)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
        <p className="prose">
          Cricket is close in the busy 50–60% bin and a little shy above it: favourites given 60–80% won more often than
          that. The retired chess model was overconfident in a player win. The current chess model is much closer, with
          small samples at the edges.
        </p>
      </section>

      <section className="forecast-section prose" id="track-record">
        <h2>Locked-forecast track record</h2>
        <p>
          Separate from the backtest, {count(locked.length)} cricket forecasts were locked before their matches and
          published on the <Link href="/predictions">forecasts page</Link>. {count(scored)} have been scored so far: the
          scoring job last wrote the file on {formatUkDate(checked.trackUpdatedAt)}
          {trackRecord.cricket && trackRecord.cricket.n > 0
            ? `, and the favourite won ${count(trackRecord.favouritesWon)} of ${count(trackRecord.cricket.n)} (log loss ${fixed(trackRecord.cricket.logLoss)}, Brier ${fixed(trackRecord.cricket.brier)})`
            : ''}
          . Unscored rows are left blank when Cricsheet has no scoreable result.
        </p>
      </section>

      <section className="forecast-section prose" id="versions">
        <h2>Model versions</h2>
        <p>
          From 1 Jan 2027 the live champions are Glicko-2: cricket <code>{cricketChampion?.id ?? 'cricket-0.3.0-draft'}</code> and
          chess <code>{chessChampion?.id ?? 'chess-0.4.0-draft'}</code>. Cricket held-out log loss 0.5689 / Brier 0.3917 on 753
          matches. Chess held-out log loss 0.9156 / Brier 0.5457 on 753 games. Cricket Glicko-2 uses career ratings rather
          than a 12-month window. Chess Glicko-2 still predicts a draw for almost every game. Earlier locked rows keep the
          Elo model that wrote them. 0.2.0-draft and 0.3.0-draft remain the published Elo studies. Parameters and the
          changelog are on the{' '}
          <Link href="/predictions/model-card">model card</Link>.
        </p>
      </section>

      <section className="forecast-section prose" id="limits">
        <h2>Honest limits</h2>
        <ul>
          <li>
            The held-out gains are modest outside the chess draw fix. Cricket beats a coin by{' '}
            {fixed((cricketCoin?.logLoss ?? 0) - (cricket.engine.logLoss ?? 0))} in log loss, and no change tried on it so far
            has cleared the 0.01 held-out bar.
          </li>
          <li>
            Chess game dates were corrected on {formatUkDate(checked.chessDatesFixedOn)}: some games had carried their
            event’s start date instead of their round date. The 0.3.0 chess backtest was re-run on{' '}
            {formatUkDate(chessDatesRerun.checkedOn)} with the same calendar split and published K. Those figures replace
            the pre-fix 0.3.0 numbers from {formatUkDate(chessDatesRerun.previous.checkedOn)}. The change was small: held-out
            log loss moved from {fixed(chessDatesRerun.previous.heldOut.engine.logLoss)} on{' '}
            {count(chessDatesRerun.previous.heldOut.engine.counted)} games to{' '}
            {fixed(chessDatesRerun.heldOut.engine.logLoss)} on {count(chessDatesRerun.heldOut.engine.counted)} games.
            The long-window chess file was not date-corrected and was not re-scored.
          </li>
          <li>
            T20 internationals are about four in five of the cricket matches, many of them neutral-venue qualifiers, so the
            cricket headline is mostly a T20 number. Where a home side is known, a simple home-win rate picks more winners
            than the model does.
          </li>
          <li>
            A Test’s date is its first day, and its result updates every later date. Overlapping Tests can leak a little.
          </li>
          <li>
            The chess sample is elite broadcast games, with three events making up most of it. It is not a random sample of
            chess, and online and club games are absent.
          </li>
          <li>Games on the same day share a rating: a late game in a round does not see the morning’s results.</li>
          <li>
            The live cricket record is still small: {count(scored)} scored rows is not a large enough sample to settle
            the model. A backtest is not a substitute for a long track record.
          </li>
        </ul>
      </section>
    </article>
  )
}
