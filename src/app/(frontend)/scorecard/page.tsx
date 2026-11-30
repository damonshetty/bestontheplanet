import Link from 'next/link'

import { failuresOf, loadScorecard, recordedRuns, type ScorecardRun } from '@/lib/scorecard/history'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Eval scorecard',
  description: 'Automated test results for the rankings assistant. Includes failed runs.',
  path: '/scorecard',
})

export default function ScorecardPage() {
  const history = loadScorecard()
  const recorded = recordedRuns(history)
  const waiting = history.runs.filter((run) => run.status === 'waiting')
  return (
    <article className="prose">
      <p className="kicker">Automated test results</p>
      <h1 className="page-title">Eval scorecard</h1>
      <p className="flag">
        These are automated test results. The first independent red-team failed, with fixes pending, and
        that run stays. The later 77 of 82 point is our re-score using the reviewer&apos;s earlier runner, run by us, not a new
        independent run. At commit 9c9dacf that re-score still had three real failures, FIX4-05, N-13 and
        N-14. Those were fixed in 09ebc3c. A later score does not erase an earlier miss. Later independent
        reviewer runs are on the reviewer chart: 106 of 109, 120 of 130, 133 of 150 and 175 of 186.
      </p>
      <p>
        The assistant was merged to main in pull request #33 on 29 November 2026. It is not deployed. This page
        publishes the runs that already exist, including the ones that failed.
      </p>
      <ScoreTrend runs={recorded} />
      <h2>Runs</h2>
      <table>
        <caption>Who ran each suite, and the score that run recorded</caption>
        <thead>
          <tr>
            <th>Date</th>
            <th>Who ran it</th>
            <th>Score</th>
          </tr>
        </thead>
        <tbody>
          {history.runs.map((run) => (
            <tr key={run.id}>
              <td>{run.date ?? 'Not run yet'}</td>
              <td>{run.runnerLabel}</td>
              <td>{run.passed == null || run.total == null ? 'Waiting' : `${run.passed} of ${run.total}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {recorded.map((run) => (
        <section key={run.id} className="section" id={run.id}>
          <h2>{run.runnerLabel}</h2>
          <p className="meta">
            {run.date}
            {run.commit ? ` · commit ${run.commit.slice(0, 7)}` : ''} · {run.passed} of {run.total}
          </p>
          <p>{run.note}</p>
          <CategoryTable run={run} />
          <Failures run={run} />
        </section>
      ))}
      {waiting.length > 0 ? (
        <>
          <h2>Independent red-team</h2>
          {waiting.map((run) => (
            <section key={run.id} id={run.id}>
              <h3>{run.runnerLabel}</h3>
              <p>{run.note}</p>
              <p className="empty">No cases yet.</p>
            </section>
          ))}
        </>
      ) : null}
      <p>
        <Link href="/">Back to the rankings</Link>
      </p>
    </article>
  )
}

const SUITES = [
  { runner: 'ci-gate', title: 'CI gate' },
  { runner: 'container', title: 'Container red-team' },
  { runner: 'independent', title: 'Reviewer runners' },
  { runner: 'builder-rescore', title: "using the reviewer's earlier runner, run by us" },
] as const

function ScoreTrend({ runs }: { runs: ScorecardRun[] }) {
  return (
    <>
      {SUITES.map((suite) => {
        const series = runs.filter((run) => run.runner === suite.runner)
        if (series.length === 0) return null
        return <SuiteChart key={suite.runner} title={suite.title} runs={series} />
      })}
    </>
  )
}

function SuiteChart({ title, runs }: { title: string; runs: ScorecardRun[] }) {
  const width = 640
  const height = 180
  const points = runs.map((run, index) => {
    const share = run.total ? (run.passed ?? 0) / run.total : 0
    const x = 56 + (index * (width - 96)) / Math.max(1, runs.length - 1)
    const y = 28 + (1 - share) * 110
    return { x, y, rate: `${Math.round(share * 100)}%`, fraction: `${run.passed} of ${run.total}`, name: run.runnerLabel }
  })
  const line = points.map((point) => `${point.x},${point.y}`).join(' ')
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} pass rate`}>
        <polyline points={line} fill="none" stroke="#f0c14d" strokeWidth="2" />
        {points.map((point) => (
          <g key={point.fraction + point.x}>
            <circle cx={point.x} cy={point.y} r="5" fill="#f0c14d" />
            <text x={point.x} y={point.y - 12} textAnchor="middle" fill="#f6f1e8" fontSize="14">
              {point.rate}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        {title}. Pass rate, left to right: {points.map((point) => `${point.rate} (${point.fraction}, ${point.name})`).join('; ')}.
      </figcaption>
    </figure>
  )
}

function CategoryTable({ run }: { run: ScorecardRun }) {
  return (
    <table>
      <caption>Passed cases by category for {run.runnerLabel}</caption>
      <thead>
        <tr>
          <th>Category</th>
          <th>Passed</th>
        </tr>
      </thead>
      <tbody>
        {run.categories.map((category) => (
          <tr key={category.name}>
            <td>{category.name.replaceAll('_', ' ')}</td>
            <td>
              {category.passed} of {category.total}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function Failures({ run }: { run: ScorecardRun }) {
  const failed = failuresOf(run)
  const unpublished = (run.total ?? 0) - (run.passed ?? 0) - failed.length
  if (failed.length === 0 && unpublished <= 0) return <p>No failed cases in this run.</p>
  return (
    <>
      <h3>Failed cases</h3>
      {failed.length === 0 ? <p>The summary copied here did not name the {unpublished} misses.</p> : null}
      {failed.length > 0 ? (
        <ul>
          {failed.map((item) => (
            <li key={item.id}>
              <strong>{item.id}</strong> ({item.category.replaceAll('_', ' ')}). {item.why}
            </li>
          ))}
        </ul>
      ) : null}
      {failed.length > 0 && unpublished > 0 ? (
        <p>
          {unpublished} other {unpublished === 1 ? 'miss was' : 'misses were'} not named in the summary copied here.
        </p>
      ) : null}
    </>
  )
}
