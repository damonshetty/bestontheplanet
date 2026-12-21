import Link from 'next/link'

import { ForecastDisclaimer } from '@/components/forecast-disclaimer'
import { chessCoverage, cricketCoverage } from '@/lib/governance/coverage'
import {
  modelCardPath,
  modelCards,
  type ModelCard,
} from '@/lib/governance/model-cards'
import { NOT_YET_MEASURED, type CardMetric } from '@/lib/governance/repo'
import { enforcedChecks, RISK_REGISTER, testFileUrl, type RiskRow } from '@/lib/governance/risk-register'
import { MODEL_CARDS_PATH, RESPONSIBLE_AI_PATH, RESPONSIBLE_AI_SECTIONS } from '@/lib/governance/responsible-ai'
import { count, fixed, pct } from '@/lib/forecasts/public'
import { operatorEmail } from '@/lib/operator'

export const METRIC_HELP =
  'Lower is better for Brier and for log loss. Brier is the squared error of the probabilities. Log loss penalises a low probability on the result that happened. Accuracy is the share of matches where the unique favourite happened. A tie for the favourite is not counted as a hit.'

function exactNumber(value: number): string {
  return JSON.stringify(value)
}

function MetricBlock({ metric }: { metric: CardMetric }) {
  if (metric.status === 'not_yet_measured') {
    return (
      <section>
        <h3>{metric.label}</h3>
        <p>
          <strong>{NOT_YET_MEASURED}</strong>. {metric.reason}
        </p>
      </section>
    )
  }
  const { source } = metric
  return (
    <section>
      <h3>{metric.label}</h3>
      {metric.unrounded ? (
        <p>
          {count(metric.counted)} scored. Accuracy {exactNumber(metric.accuracy)}. Brier {exactNumber(metric.brier)}. Log
          loss {exactNumber(metric.logLoss)}.
          {metric.ece != null ? <> ECE {exactNumber(metric.ece)}.</> : null}
          {metric.meetsMargin == null
            ? ' Uncalibrated champion on the shared matches.'
            : ` Log-loss gain versus the champion ${exactNumber(metric.logLossGain ?? 0)}. Meets the 0.01 margin: ${metric.meetsMargin ? 'yes' : 'no'}. Not promoted.`}
        </p>
      ) : (
        <p>
          {count(metric.counted)} scored. Accuracy {pct(metric.accuracy)}. Brier {fixed(metric.brier, 4)}. Log loss{' '}
          {fixed(metric.logLoss, 4)}.
        </p>
      )}
      <p className="meta">
        Source file <code>{source.file}</code>. Command <code>{source.command}</code>. Date in the report {source.date}.
        Commit <code>{source.commit}</code>. {source.detail}
      </p>
    </section>
  )
}

export function ModelCardArticle({ card }: { card: ModelCard }) {
  return (
    <article className="prose">
      <p className="kicker">
        {card.kind === 'score-method' ? 'Score method' : 'Forecast model'} · {card.role}
        {card.publicOnSite ? '' : ' · not shown on the public sport pages'}
      </p>
      <h1 className="page-title">
        {card.name} {card.version}
      </h1>
      <ForecastDisclaimer />
      <p>
        <Link href={MODEL_CARDS_PATH}>All model cards</Link>
        {' · '}
        <Link href={RESPONSIBLE_AI_PATH}>Responsible AI</Link>
        {card.methodologyHref ? (
          <>
            {' · '}
            <Link href={card.methodologyHref}>Method note</Link>
          </>
        ) : null}
      </p>
      <h2>Intended use</h2>
      {card.intendedUse.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <h2>Out of scope</h2>
      <ul>
        {card.outOfScope.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Inputs</h2>
      <ul>
        {card.inputs.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Data sources</h2>
      <ul>
        {card.dataSources.map((source) => (
          <li key={source.name}>
            <strong>{source.name}</strong>. {source.licence} Used for: {source.usedFor}
            {source.url ? (
              <>
                {' '}
                <a href={source.url}>{source.url}</a>
              </>
            ) : null}
          </li>
        ))}
      </ul>
      <h2>Window</h2>
      <p>{card.window}</p>
      <h2>Evaluation</h2>
      <p>{METRIC_HELP}</p>
      {card.metrics.map((metric) => (
        <MetricBlock key={metric.label} metric={metric} />
      ))}
      <h2>Known limitations</h2>
      <ul>
        {card.limitations.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Fairness and representation</h2>
      {card.fairness.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <h2>Versioning</h2>
      <ul>
        {card.versioning.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <h2>Who approves a change</h2>
      {card.approval.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      {card.related.length ? (
        <>
          <h2>Related</h2>
          <ul>
            {card.related.map((link) => (
              <li key={link.href}>
                <Link href={link.href}>{link.label}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </article>
  )
}

export function ModelCardIndex() {
  const cards = modelCards()
  const groups: { heading: string; intro: string; kind: ModelCard['kind'] }[] = [
    {
      heading: 'Score methods',
      intro: 'The draft current-form weights. Cricket and chess are the public rankings. The others stay in the code and are not shown.',
      kind: 'score-method',
    },
    {
      heading: 'Live forecast models',
      intro: 'The champions stored on the site track. A retired version is not listed here.',
      kind: 'site-forecast',
    },
    {
      heading: 'Forecast service',
      intro: 'The champion the .NET service seeds. Its scored rows are a synthetic fixture.',
      kind: 'service-forecast',
    },
  ]
  return (
    <article className="prose">
      <p className="kicker">Method · model cards</p>
      <h1 className="page-title">Model cards</h1>
      <ForecastDisclaimer />
      <p>
        Each card is built from the method config and from a backtest file in this repository. A figure that has no run
        is marked “{NOT_YET_MEASURED}”.{' '}
        <Link href={RESPONSIBLE_AI_PATH}>Responsible AI and the risk register</Link>.
      </p>
      {groups.map((group) => (
        <section key={group.kind}>
          <h2>{group.heading}</h2>
          <p>{group.intro}</p>
          <ul className="hub-list">
            {cards
              .filter((card) => card.kind === group.kind)
              .map((card) => (
                <li key={card.slug}>
                  <Link href={modelCardPath(card.slug)}>
                    <strong>
                      {card.name} {card.version}
                    </strong>
                    <div>
                      {card.role}
                      {card.publicOnSite ? '' : '. Not shown on the public sport pages.'}
                    </div>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </article>
  )
}

function CheckLinks({ row }: { row: RiskRow }) {
  if (row.checks.length === 0) return <span>No test is linked.</span>
  return (
    <ul>
      {row.checks.map((check) => (
        <li key={`${check.file}:${check.symbol}`}>
          <a href={testFileUrl(check.file)}>
            <code>{check.file}</code>
          </a>
          {check.enforces ? ', enforced' : ', related test, does not block publication'}: {check.symbol}
        </li>
      ))}
    </ul>
  )
}

export function RiskRegisterTable() {
  return (
    <div className="scroll-x">
      <table className="stat-table">
        <thead>
          <tr>
            <th scope="col">Risk</th>
            <th scope="col">Control</th>
            <th scope="col">Test or gap</th>
          </tr>
        </thead>
        <tbody>
          {RISK_REGISTER.map((row) => (
            <tr key={row.id}>
              <th scope="row">{row.risk}</th>
              <td>{row.control}</td>
              <td>
                <strong>{row.enforcement === 'enforced' ? 'Enforced' : 'Gap'}</strong>
                {row.gap ? <p>{row.gap}</p> : null}
                <CheckLinks row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ResponsibleAiArticle() {
  const email = operatorEmail()
  const cricket = cricketCoverage()
  const chess = chessCoverage()
  return (
    <article className="prose">
      <p className="kicker">Method · responsible AI</p>
      <h1 className="page-title">Responsible AI</h1>
      <ForecastDisclaimer />
      {RESPONSIBLE_AI_SECTIONS.map((section) => (
        <section key={section.heading}>
          <h2>{section.heading}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </section>
      ))}
      <p>
        {email ? (
          <>
            The public contact is <a href={`mailto:${email}`}>{email}</a>. The same address is on the{' '}
            <Link href="/about">About page</Link>.
          </>
        ) : (
          <>
            A public contact email is not configured in this build. The <Link href="/about">About page</Link> says where
            it will appear.
          </>
        )}
      </p>
      <p>
        Coverage counted from the current backtest files, for the cards: cricket {count(cricket.records)} matches
        checked {cricket.checkedOn}, chess {count(chess.records)} games checked {chess.checkedOn}, of which{' '}
        {count(chess.womensGames)} have “women” in the event name or the source URL.
      </p>
      <p>
        <Link href={MODEL_CARDS_PATH}>Read the model cards</Link>.
      </p>
      <h2>Risk register</h2>
      <p>
        A control is marked enforced only when a test in this repository fails the build if that control breaks. Anything
        else is a gap, including a unit test that does not gate publication.
      </p>
      <RiskRegisterTable />
      <p className="meta">
        Enforced checks on this page: {RISK_REGISTER.reduce((sum, row) => sum + enforcedChecks(row).length, 0)}. Gaps:{' '}
        {RISK_REGISTER.filter((row) => row.enforcement === 'gap').length}.
      </p>
    </article>
  )
}
