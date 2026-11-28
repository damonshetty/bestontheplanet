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
        that run stays. The re-score after the fix found no real failures. A later score does not erase an
        earlier miss.
      </p>
      <p>
        The assistant itself is in draft pull request #33 and is not merged. This page publishes the runs that
        already exist, including the ones that failed.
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

function ScoreTrend({ runs }: { runs: ScorecardRun[] }) {
  const width = 640
  const height = 180
  const points = runs.map((run, index) => {
    const share = run.total ? (run.passed ?? 0) / run.total : 0
    const x = 48 + (index * (width - 80)) / Math.max(1, runs.length - 1)
    const y = 20 + (1 - share) * 120
    return { x, y, label: `${run.passed}/${run.total}`, name: run.runnerLabel }
  })
  const line = points.map((point) => `${point.x},${point.y}`).join(' ')
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Share of cases that passed, one point per recorded run">
        <polyline points={line} fill="none" stroke="#f0c14d" strokeWidth="2" />
        {points.map((point) => (
          <g key={point.label + point.x}>
            <circle cx={point.x} cy={point.y} r="5" fill="#f0c14d" />
            <text x={point.x} y={point.y - 12} textAnchor="middle" fill="#f6f1e8" fontSize="14">
              {point.label}
            </text>
          </g>
        ))}
      </svg>
      <figcaption>
        Left to right: {points.map((point) => point.label).join(', then ')}. The failed independent run at 68 of 82 stays. The later point is the after-fix re-score.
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
  if (failed.length === 0) return <p>No failed cases in this run.</p>
  return (
    <>
      <h3>Failed cases</h3>
      <ul>
        {failed.map((item) => (
          <li key={item.id}>
            <strong>{item.id}</strong> ({item.category.replaceAll('_', ' ')}). {item.why}
          </li>
        ))}
      </ul>
    </>
  )
}
