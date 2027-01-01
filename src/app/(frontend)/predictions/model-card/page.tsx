import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { formatUkDate } from '@/lib/format'
import { calibrationTable } from '@/lib/governance/metrics'
import { FORECASTS, count, fixed } from '@/lib/forecasts/public'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'Forecast model card',
  description: 'The forecast models, their versions and parameters, what they are for and where they are weak.',
  path: '/predictions/model-card',
  indexable: false,
})

export default function ModelCardPage() {
  if (!forecastsPublic()) notFound()
  const { models, study030 } = FORECASTS
  const calibration = calibrationTable()
  const chessFit = study030.chess.frozenFit as { whiteElo?: number; nu0?: number; nuSlope?: number; matchesUsed?: number } | null
  return (
    <article>
      <p className="kicker">Forecasts · model card</p>
      <h1 className="page-title">Forecast model card</h1>
      <ForecastDisclaimer />
      <ForecastLinks current="/predictions/model-card" />
      <p className="prose">
        The structured cards, including the score methods and the .NET champion, are on the{' '}
        <Link href="/methodology/model-cards">model cards</Link> page. The{' '}
        <Link href="/methodology/responsible-ai">responsible AI</Link> page has the risk register.
      </p>

      <section className="forecast-section prose">
        <h2>What the model does</h2>
        <p>
          Given two sides, it returns the probability of each result: a win for either side in cricket, and White win,
          draw or Black win in chess. It uses only results dated before the match. It does not use prices from anyone
          else, team news, or the weather.
        </p>
        <h2>Intended use</h2>
        <p>
          A demonstration of how a rating system turns into probabilities, and how those probabilities are checked
          afterwards. It is not advice of any kind, and it is not a tool for gambling.
        </p>
      </section>

      <section className="forecast-section">
        <h2>Versions in use</h2>
        <div className="scroll-x">
          <table className="stat-table">
            <thead>
              <tr>
                <th scope="col">Model</th>
                <th scope="col">Role</th>
                <th scope="col">Since</th>
                <th scope="col" className="num">
                  Held-out games
                </th>
                <th scope="col" className="num">
                  Held-out log loss
                </th>
                <th scope="col" className="num">
                  Held-out gain of the last change tested
                </th>
              </tr>
            </thead>
            <tbody>
              {models.map((model) => (
                <tr key={model.id}>
                  <th scope="row">{model.id}</th>
                  <td>{model.role}</td>
                  <td>{model.promotedAt ? formatUkDate(model.promotedAt) : '—'}</td>
                  <td className="num">{model.heldOut ? count(model.heldOut.counted) : '—'}</td>
                  <td className="num">{fixed(model.heldOut?.logLoss ?? null, 4)}</td>
                  <td className="num">{fixed(model.heldOut?.gain ?? null, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="meta">
          Gain is how much held-out log loss the last change tested would have saved. For the two 0.2.0 models that change
          was a retune of K, half-life and form weight; it was under the 0.01 bar, so it was not adopted. For chess 0.3.0 it
          is the gain over 0.2.0, which led to the promotion. The full split and baselines are on the{' '}
          <Link href="/methodology/backtests">backtest page</Link>.
        </p>
      </section>

      <section className="forecast-section prose">
        <h2>Parameters</h2>
        {models
          .filter((model) => model.role === 'champion')
          .map((model) => (
            <div key={model.id}>
              <h3>{model.id}</h3>
              <ul>
                {model.id === 'cricket-0.3.0-draft' || model.id === 'chess-0.4.0-draft' ? (
                  <>
                    <li>
                      Glicko-2 career rating, rating deviation and volatility. Rating starts at 1500, deviation at 350,
                      volatility at 0.06, τ 0.5, one rating period every 7 days.
                    </li>
                    {model.sport === 'cricket' ? (
                      <li>
                        Home advantage is +60 Elo, fit on training matches only. A neutral or unknown venue adds 0. Career
                        ratings are used rather than a 12-month window. Draws are not scored.
                      </li>
                    ) : (
                      <li>
                        White offset and draw curve are fit on training games only. The model still predicts a draw for
                        almost every game.
                      </li>
                    )}
                    <li>
                      Held-out log loss {fixed(model.heldOut?.logLoss ?? null, 4)} and Brier{' '}
                      {fixed(model.heldOut?.brier ?? null, 4)} on {count(model.heldOut?.counted ?? 0)}{' '}
                      {model.sport === 'chess' ? 'games' : 'matches'} from the December 2026 study.
                    </li>
                  </>
                ) : (
                  <>
                    <li>
                      Elo starts at {count(model.elo.initial)} at the opening of a {model.windowMonths}-month window. K{' '}
                      {model.elo.kFactor}, scale {model.elo.scale}. Results lose half their weight every {model.halfLifeMonths}{' '}
                      months.
                    </li>
                    <li>
                      Glicko-2 rating deviation starts at {model.deviation.initial}, volatility {model.deviation.volatility}, τ{' '}
                      {model.deviation.tau}, one rating period every {model.deviation.ratingPeriodDays} days. A wide deviation
                      pulls a probability toward even.
                    </li>
                    {model.chessContext && chessFit ? (
                      <li>
                        White’s first move is worth +{chessFit.whiteElo} Elo. Draws use a Davidson term, ν = ν0 + slope ×
                        (average rating − 1500) / 400, with ν0 {chessFit.nu0} and slope {chessFit.nuSlope}. Fit on{' '}
                        {count(chessFit.matchesUsed ?? 0)} earlier games and frozen.
                      </li>
                    ) : null}
                    {model.sport === 'cricket' && !model.cricketContext ? (
                      <li>
                        One shared team rating, with format weights Test 1, ODI 0.75, T20 0.55. No home term and no draw. A
                        drawn Test, a tie or a no-result is not scored.
                      </li>
                    ) : null}
                  </>
                )}
              </ul>
            </div>
          ))}
      </section>

      <section className="forecast-section prose">
        <h2>Changelog</h2>
        <ul>
          <li>
            <strong>0.2.0-draft, 24 Oct 2026.</strong> Elo point rating with Glicko-2 deviation, 12-month window, six-month
            half-life. Chess draw ν fixed at 0.55 for classical games. No home or first-move term.
          </li>
          <li>
            <strong>0.3.0-draft, 25 Oct 2026, study.</strong> Cricket: one rating per format, a fitted home offset and a
            Test draw term. Chess: a fitted White offset and a draw rate that rises with rating level. Fit on earlier dates
            only.
          </li>
          <li>
            <strong>0.3.1-draft, 1 Nov 2026, study only.</strong> Cricket home offsets per format and three Test-draw
            curves. It lost held-out log loss and was not promoted.
          </li>
          <li>
            <strong>1 Nov 2026: chess promoted to 0.3.0-draft.</strong> Held-out log loss fell by more than the 0.01 bar.
            Cricket stayed on 0.2.0-draft because its 0.3.0 held-out score was worse.
          </li>
          <li>
            <strong>1 Jan 2027: Glicko-2 promoted for both sports.</strong> Cricket champion{' '}
            <code>cricket-0.3.0-draft</code>, held-out log loss 0.5689 / Brier 0.3917 on 753 matches. Chess champion{' '}
            <code>chess-0.4.0-draft</code>, held-out log loss 0.9156 / Brier 0.5457 on 753 games. Cricket Glicko-2 uses
            career ratings rather than a 12-month window. Chess Glicko-2 still predicts a draw for almost every game.
            Locked forecasts keep the model that wrote them.
          </li>
        </ul>
        <p>
          A new version needs a held-out log-loss gain of at least 0.01 on at least two events. A promotion never rewrites a
          locked forecast.
        </p>
      </section>

      <section className="forecast-section">
        <h2>Calibration challengers</h2>
        <p className="prose">
          Platt scaling, isotonic regression and temperature scaling are fit only on matches dated before the match being
          predicted, then scored on the same later matches as the uncalibrated champion. The numbers below are the
          unrounded values from <code>{calibration.command}</code> at commit <code>{calibration.commit}</code> on{' '}
          {calibration.generatedAt}. None of them replaces the champion. A promotion needs a log-loss gain of at least
          0.01 and a sign-off from Damon.
        </p>
        {calibration.sports.map((sport) => (
          <div key={sport.championId}>
            <h3>
              {sport.championId}, {sport.from} to {sport.to}
            </h3>
            <div className="scroll-x">
              <table className="stat-table">
                <thead>
                  <tr>
                    <th scope="col">Method</th>
                    <th scope="col" className="num">
                      n
                    </th>
                    <th scope="col" className="num">
                      Log loss
                    </th>
                    <th scope="col" className="num">
                      Brier
                    </th>
                    <th scope="col" className="num">
                      Accuracy
                    </th>
                    <th scope="col" className="num">
                      ECE
                    </th>
                    <th scope="col" className="num">
                      Log-loss gain
                    </th>
                    <th scope="col">Meets 0.01</th>
                  </tr>
                </thead>
                <tbody>
                  {sport.methods.map((method) => (
                    <tr key={method.label}>
                      <th scope="row">{method.label}</th>
                      <td className="num">{count(method.n)}</td>
                      <td className="num">{JSON.stringify(method.logLoss)}</td>
                      <td className="num">{JSON.stringify(method.brier)}</td>
                      <td className="num">{JSON.stringify(method.accuracy)}</td>
                      <td className="num">{JSON.stringify(method.ece)}</td>
                      <td className="num">{method.logLossGain == null ? '—' : JSON.stringify(method.logLossGain)}</td>
                      <td>{method.meetsMargin == null ? '—' : method.meetsMargin ? 'yes' : 'no'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      <section className="forecast-section prose">
        <h2>Known limits</h2>
        <ul>
          <li>The cricket forecasts are team against team. They are not a model of players.</li>
          <li>
            The cricket model is only modestly better than a coin on log loss. Where a home side is known, a simple
            home-win rate picks more winners than it does.
          </li>
          <li>The chess sample is elite broadcast games, mostly from three events. It is not a random sample of chess.</li>
          <li>
            The full list is on the <Link href="/methodology/backtests#limits">backtest page</Link>.
          </li>
        </ul>
      </section>
    </article>
  )
}
