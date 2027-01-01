import Link from 'next/link'

import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'How forecasts are made',
  description: 'Rating deviation, margin, sport adapters, the replay harness and the rule for a new model version.',
  path: '/methodology/forecasting',
})

export default function ForecastingPage() {
  const showPredictions = forecastsPublic()
  return (
    <article>
      <p className="kicker">Method · forecasts</p>
      <h1 className="page-title">How forecasts are made</h1>
      {showPredictions ? (
        <>
          <ForecastDisclaimer />
          <ForecastLinks current="/methodology/forecasting" />
        </>
      ) : null}
      <div className="prose">
      <p>
        {showPredictions ? (
          <>
            The <Link href="/predictions">forecasts page</Link> shows the probabilities locked before each match and how
            they are scored. The <Link href="/methodology/backtests">backtest write-up</Link> has the data, the numbers and
            the calibration charts.
          </>
        ) : (
          <>The public forecasts page is switched off.</>
        )}{' '}
        The method is a draft. The weights below are the published starting point and are not an approved fit.
      </p>
      <h2>Point rating and deviation</h2>
      <p>
        The point rating stays Elo-style. Expected score is 1 / (1 + 10 ^ ((opponent − own) / 400)). K is still scaled by
        event tier and kept between half and 1.5 times the base, then multiplied by margin and by the sport weight. K
        remains a parameter because the backtest can change it.
      </p>
      <p>
        Uncertainty is Glicko-2’s rating deviation and volatility, updated on the same games. The worked constants are
        the usual ones: deviation starts at 350, volatility at 0.06, system constant τ at 0.5, and a rating period is 7
        days. After a player’s last result, empty periods widen the deviation up to 350. The published 95% band is the
        point rating ± 1.96 deviations. A forecast shrinks the rating gap by Glickman’s g function of the combined
        deviation, so a long layoff moves a probability toward even instead of treating a stale number as exact.
      </p>
      <h2>Margin of victory</h2>
      <p>
        Where the sport has a published margin, the Elo step is multiplied by min(cap, 1 + α ln(1 + margin)). Snooker uses
        the frame difference (α 0.12, cap 1.5). Darts uses the leg difference (α 0.1, cap 1.45). Cricket uses the
        contribution gap when both figures are stored (α 0.05, cap 1.4). A missing margin stays at multiplier 1. It is
        not treated as a close result and it is not treated as zero. Chess has no margin. Formula 1 uses finishing order
        rather than a time gap.
      </p>
      <h2>Sport adapters</h2>
      <p>
        Formula 1 updates the point rating with a Plackett-Luce gradient on the finishing order. Win probabilities for a
        race are the Plackett-Luce chances of finishing first and sum to 1. Deviation still moves from one comparison
        with the rest of the field.
      </p>
      <p>
        Cricket stays one published list. A match is scored pairwise from the stored contributions, and each pair is
        divided by the number of opponents so one innings is not several matches. Draft format weights are Test 1, ODI
        0.75, T20 0.55. Draft role weights are batting 1, bowling 1, keeping 0.8, all-round 1. A blank format or role
        stays at 1.
      </p>
      <p>
        Chess draft time-control weights are classical 1, rapid 0.55, blitz 0.3, bullet 0.15. Forecasts add a Davidson
        draw term. Draft ν is classical 0.55, rapid 0.35, blitz 0.22, bullet 0.12. Snooker and darts have no draw.
      </p>
      <h2>What a probability uses</h2>
      <p>
        The pre-match rating blends the Elo number with a recency-weighted result rate. The blend follows the published
        live-rating and recent-results weights, times a recent-weight factor that starts at 1. Only results from earlier
        calendar dates are visible. The same 12-month window and half-life as the ranking apply. A predicted frame or leg
        score, when a race-to distance is stored, is that win probability turned into a race-to total. It is not a
        frame-by-frame simulation, and the track record does not score the margin. It scores who won, or who finished
        first.
      </p>
      <h2>Backtest and a new model version</h2>
      <p>
        The harness replays events in date order. Before each event it records the forecast, then the result is allowed
        to move the rating. It reports accuracy, multiclass Brier score, log loss and calibration bins of the favourite’s
        probability. Multiclass Brier is the sum of squared errors across outcomes, so a perfect call is 0 and a
        two-way coin flip is 0.5. Log loss is the negative natural log of the probability on what happened.
      </p>
      <p>
        <code>npm run retune</code> tries a grid of K (16, 24, 32), half-life (4, 6, 9 months) and recent-weight factor
        (0.8, 1, 1.25). The grid is chosen on a training prefix by walk-forward log loss. The last quarter of distinct
        dates is held out and is not used to pick the candidate. A new prediction-model version is stored only when that
        candidate’s held-out log loss is lower by at least 0.01 and the held-out set has at least two events. A smaller
        move, or a single event, keeps the current model. The job does not rewrite the ranking
        methodology version and it does not alter a locked prediction. A later model can add its own locked row beside
        the old one.
      </p>
      <p>
        When a verified result closes a fixture, the site writes a prediction evaluation: Brier, log loss, whether the
        unique favourite happened, and the calibration bin. Pending and single-source results do not evaluate anything.
      </p>
      <h2>Study version 0.3.0</h2>
      <p>
        Cricket and chess have a study version, 0.3.0-draft. The demonstration ranking on this site stays 0.2.0-draft.
        Cricket fits a home-advantage offset on earlier matches and adds it to the home side. A neutral venue stays at
        zero. Each format keeps its own Elo, shrunk toward the pooled rating, and Tests use a Davidson draw term. Chess
        fits a White first-move offset and a Davidson draw parameter that can rise with the rating level. Both fits see
        earlier dates only. Chess forecasts moved to 0.3.0-draft on 1 Nov 2026 because it beat 0.2.0 on held-out dates.
        Cricket stayed on 0.2.0-draft until 1 Jan 2027.{' '}
      </p>
      <h2>Live champions from 1 January 2027</h2>
      <p>
        Damon approved Glicko-2 as the live champion for both sports after the December 2026 held-out study. New locks
        use <code>cricket-0.3.0-draft</code> and <code>chess-0.4.0-draft</code>. A forecast that was already locked keeps
        the model that wrote it.
      </p>
      <p>
        Cricket Glicko-2 scored held-out log loss 0.5689 and Brier 0.3917 on 753 matches, against 0.6579 and 0.4659 for
        <code>cricket-0.2.0-draft</code> (gain 0.0890, paired bootstrap 95% interval 0.0676 to 0.1118). It uses career
        ratings rather than a 12-month window, and a home term fit on training matches only.
      </p>
      <p>
        Chess Glicko-2 scored held-out log loss 0.9156 and Brier 0.5457 on 753 games, against 0.9302 and 0.5520 for
        <code>chess-0.3.0-draft</code> (gain 0.0146, paired bootstrap 95% interval 0.0047 to 0.0243). It still predicts a
        draw for almost every game.
        {showPredictions ? (
          <>
            The scores are in the <Link href="/methodology/backtests">backtest write-up</Link>.
          </>
        ) : null}
      </p>
      <p>
        The <Link href="/methodology/model-cards">model cards</Link> list the live forecast champions, the score
        methods, and the .NET service champion, with the measured scores and their source files.{' '}
        <Link href="/methodology/responsible-ai">Responsible AI</Link> explains the guardrails and the risk register.{' '}
        <Link href="/methodology">Back to the scoring methods</Link>
      </p>
      </div>
    </article>
  )
}