import Link from 'next/link'

import { getMethods } from '@/lib/data'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

export const metadata = pageMetadata({
  title: 'How the score works',
  description: 'The draft current-form method: rolling window, recency decay, opposition and activity rules.',
  path: '/methodology',
})

export default async function MethodologyIndexPage() {
  const methods = await getMethods()
  return (
    <article className="prose">
      <p className="kicker">Method</p>
      <h1 className="page-title">How the score works</h1>
      <p>
        The ranking measures current form. It is not a career total and it is not an official points table. Every
        launch category below is a draft. Weights are not approved.
      </p>
      <h2>The shared framework</h2>
      <p>Only verified results inside a rolling window count, and only if a second source URL was recorded.</p>
      <p>
        A result loses weight smoothly. At one half-life it weighs half as much as a result from today. The half-life
        is half the window in the launch drafts: six months in a twelve-month window. Age is measured in days, and a
        month is 30.4375 days, so the same dates always give the same weight.
      </p>
      <p>
        Head-to-head wins move an Elo-style site rating. The rating starts at 1,500 at the opening of the window. It
        is not a career rating. Field sports, such as Formula 1, update that rating from finishing position against
        the ratings of the stored field. Beating a stronger opponent, or finishing ahead of a stronger field, counts
        for more.
      </p>
      <p>
        Each input is scaled from 0 to 100 inside the current pool, then combined with the published weights. If an
        input has no verified figure, it is left out and the other weights are rescaled. Missing is never zero. People
        short of the minimum activity are provisional and are not given a rank. Retired people leave the live list.
        Inactive is a status, not a guess about health.
      </p>
      <p>Equal scores to two decimal places share a rank. There is no hidden tie-break.</p>
      <h2>Launch drafts</h2>
      {methods.length === 0 ? <p className="empty">No methodology versions yet.</p> : null}
      <ul className="hub-list">
        {methods.map((method) => (
          <li key={method.slug}>
            <Link href={`/methodology/${method.slug}`}>
              <strong>
                {method.name} {method.versionLabel}
              </strong>
              <div>
                {method.status === 'draft' ? 'Draft. ' : ''}
                {method.categoryName ?? 'Unlinked'}
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <h2>Model cards and responsible AI</h2>
      <p>
        Each live method has a card: what it is for, which data it uses, and the scores a real run produced. The
        responsible AI page says how the guardrails are checked.
      </p>
      <ul className="hub-list">
        <li>
          <Link href="/methodology/model-cards">
            <strong>Model cards</strong>
            <div>Score methods, the live forecast champions, and the forecast-service champion.</div>
          </Link>
        </li>
        <li>
          <Link href="/methodology/responsible-ai">
            <strong>Responsible AI</strong>
            <div>Guardrails, human oversight, how to report a problem, and the risk register.</div>
          </Link>
        </li>
      </ul>
      <h2>Forecasts</h2>
      <p>
        The same ratings also give match probabilities. How they are made, and how well they did on past matches, is
        written up separately.
      </p>
      <ul className="hub-list">
        <li>
          <Link href="/methodology/forecasting">
            <strong>How forecasts are made</strong>
            <div>Rating deviation, the draw term, the replay harness and the rule for a new model version.</div>
          </Link>
        </li>
        {forecastsPublic() ? (
          <>
            <li>
              <Link href="/methodology/backtests">
                <strong>Forecast backtests: the technical write-up</strong>
                <div>Data and licences, the walk-forward split, scores against baselines, and calibration.</div>
              </Link>
            </li>
            <li>
              <Link href="/methodology/calibration">
                <strong>Calibration and drift</strong>
                <div>Brier, log loss, the reliability diagram and population stability. Probabilities only.</div>
              </Link>
            </li>
            <li>
              <Link href="/predictions">
                <strong>Forecasts and track record</strong>
                <div>Probabilities locked before each match. For demonstration only, not betting advice.</div>
              </Link>
            </li>
            <li>
              <Link href="/predictions/model-card">
                <strong>Model card</strong>
                <div>Versions, parameters, intended use and known limits.</div>
              </Link>
            </li>
          </>
        ) : null}
      </ul>
    </article>
  )
}
