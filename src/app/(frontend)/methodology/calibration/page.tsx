import Link from 'next/link'
import { notFound } from 'next/navigation'

import { ReliabilityDiagram, bandText, psiCell, scoreText } from '@/components/reliability-diagram'
import { ForecastDisclaimer, ForecastLinks } from '@/components/forecast-disclaimer'
import { count, pct } from '@/lib/forecasts/public'
import { formatUkDate } from '@/lib/format'
import monitor from '@/lib/monitoring/calibration.json'
import { CALIBRATION_PATH } from '@/lib/monitoring/paths'
import type { CalibrationReport } from '@/lib/monitoring/report'
import { pageMetadata } from '@/lib/seo'
import { forecastsPublic } from '@/lib/settings'

const report = monitor as unknown as CalibrationReport

export const metadata = pageMetadata({
  title: 'Forecast calibration and drift',
  description: 'Brier, log loss, a reliability diagram and population stability for the published probabilities.',
  path: CALIBRATION_PATH,
  indexable: false,
})

export default function CalibrationPage() {
  if (!forecastsPublic()) notFound()
  const model = report.resolved.models[0]
  const short = model != null && model.rolling.every((window) => !window.complete)
  return (
    <article>
      <p className="kicker">Method · forecasts · calibration</p>
      <h1 className="page-title">Forecast calibration and drift</h1>
      <ForecastDisclaimer />
      <ForecastLinks current={CALIBRATION_PATH} />

      <section className="forecast-section prose">
        <h2>What this page shows</h2>
        <p>
          {count(report.resolved.counted)} locked {report.resolved.counted === 1 ? 'forecast has' : 'forecasts have'} a
          result. Chess has {count(report.resolved.chessResolved)}. The numbers below are recomputed from those locked
          probabilities and the result that followed. A separate block is the published cricket walk-forward, and it is
          labelled as a backtest.
        </p>
        {model ? (
          <p>
            <strong>{model.sport}</strong> {model.modelVersion}, {count(model.counted)} forecasts from{' '}
            {model.from ? formatUkDate(model.from) : '—'} to {model.to ? formatUkDate(model.to) : '—'}. Brier{' '}
            {scoreText(model.brier)}, log loss {scoreText(model.logLoss)}. The favourite happened {pct(model.accuracy)} of
            the time.
            {short
              ? ` That is short of 30, so the last-30 and last-90 rolling windows are this same set of ${count(model.counted)} and the Brier alert stays off.`
              : ''}
          </p>
        ) : (
          <p>No locked forecast has a result yet.</p>
        )}
        <p>{report.thresholds.note}</p>
      </section>

      {model ? (
        <section className="forecast-section">
          <h2>Rolling Brier</h2>
          <div className="scroll-x">
            <table className="stat-table forecast-summary-table">
              <caption>
                Rolling scores for {model.modelVersion}. A window is complete only when that many forecasts have resolved.
              </caption>
              <thead>
                <tr>
                  <th scope="col">Window</th>
                  <th scope="col" className="num">
                    Forecasts
                  </th>
                  <th scope="col">Complete</th>
                  <th scope="col" className="num">
                    Brier
                  </th>
                  <th scope="col" className="num">
                    Log loss
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">All resolved</th>
                  <td className="num">{count(model.counted)}</td>
                  <td>Yes</td>
                  <td className="num">{scoreText(model.brier)}</td>
                  <td className="num">{scoreText(model.logLoss)}</td>
                </tr>
                {model.rolling.map((window) => (
                  <tr key={window.window}>
                    <th scope="row">Last {window.window}</th>
                    <td className="num">{count(window.counted)}</td>
                    <td>{window.complete ? 'Yes' : 'No'}</td>
                    <td className="num">{scoreText(window.brier)}</td>
                    <td className="num">{scoreText(window.logLoss)}</td>
                  </tr>
                ))}
                {model.baseline ? (
                  <tr>
                    <th scope="row">Walk-forward baseline</th>
                    <td className="num">{count(model.baseline.counted)}</td>
                    <td>Backtest</td>
                    <td className="num">{scoreText(model.baseline.brier)}</td>
                    <td className="num">{scoreText(model.baseline.logLoss)}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <p>{model.brierAlertReason}</p>
          <ReliabilityDiagram
            id="resolved-reliability"
            title="Resolved forecasts: predicted probability against what happened"
            caption="Each point is a bin of the favourite’s probability. The dashed line would mean we said what then happened. The table is the same bins."
            bins={model.calibration}
            sentences={model.sentences}
          />
        </section>
      ) : null}

      <section className="forecast-section">
        <h2>Backtest calibration</h2>
        <p>
          {report.backtest.label}. Cricket {report.backtest.methodology}, {count(report.backtest.counted)} matches from{' '}
          {formatUkDate(report.backtest.from)} to {formatUkDate(report.backtest.to)}, checked{' '}
          {formatUkDate(report.backtest.checkedOn)}. Brier {scoreText(report.backtest.brier)}, log loss{' '}
          {scoreText(report.backtest.logLoss)}. This is the walk-forward already published on the{' '}
          <Link href="/methodology/backtests">backtest write-up</Link>, not the {count(report.resolved.counted)} locked
          forecasts above.
        </p>
        <ReliabilityDiagram
          id="backtest-reliability"
          title="Backtest: predicted probability against what happened"
          caption="Backtest only. The table lists every bin, including bins with no matches."
          bins={report.backtest.calibration}
          sentences={report.backtest.sentences}
        />
      </section>

      <section className="forecast-section prose">
        <h2>Input drift</h2>
        <p>
          Population stability index compares a recent window with the training window. Under 0.10 is no significant
          shift. From 0.10 up to 0.25 is a moderate shift and does not open an issue. 0.25 or above opens one issue only
          when the recent window is large enough: 30 rows for cricket, 200 rows for chess. Fewer recent rows is
          insufficient data, and the table says so with the count. It does not open an issue. Numeric bins are the
          deciles of the training window, applied unchanged to the recent window. An empty bin is kept. A bin share
          below 0.0001 is raised to 0.0001 so the logarithm is defined, and the shares are not scaled back to 1.
        </p>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>Population stability of the stored inputs. PSI is a distance, not a probability.</caption>
            <thead>
              <tr>
                <th scope="col">Feature</th>
                <th scope="col">Reference</th>
                <th scope="col" className="num">
                  Reference rows
                </th>
                <th scope="col">Recent</th>
                <th scope="col" className="num">
                  Recent rows
                </th>
                <th scope="col" className="num">
                  PSI
                </th>
                <th scope="col">Reading</th>
              </tr>
            </thead>
            <tbody>
              {report.drift.features.map((feature) => (
                <tr key={feature.name}>
                  <th scope="row">{feature.name}</th>
                  <td>
                    {formatUkDate(feature.reference.from)} – {formatUkDate(feature.reference.to)}
                  </td>
                  <td className="num">{count(feature.reference.count)}</td>
                  <td>
                    {formatUkDate(feature.recent.from)} – {formatUkDate(feature.recent.to)}
                  </td>
                  <td className="num">{count(feature.recent.count)}</td>
                  <td className="num">{psiCell(feature)}</td>
                  <td>{bandText(feature.band)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report.drift.features.map((feature) => (
          <div key={feature.name}>
            <h3>{feature.name}</h3>
            <p>
              {feature.detail} {feature.reason}
            </p>
            <div className="scroll-x">
              <table className="stat-table forecast-summary-table">
                <caption>
                  Bin counts for {feature.name}. Reference is the training window. Recent is the last 90 days of the match
                  file.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Bin</th>
                    <th scope="col" className="num">
                      Reference
                    </th>
                    <th scope="col" className="num">
                      Recent
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {feature.bins.map((bin) => (
                    <tr key={bin.label}>
                      <th scope="row">{bin.label}</th>
                      <td className="num">{count(bin.reference)}</td>
                      <td className="num">{count(bin.recent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </section>

      <section className="forecast-section prose">
        <h2>Where the figures come from</h2>
        <ul>
          {report.sources.map((source) => (
            <li key={source.path}>
              <code>{source.path}</code>
              {source.checkedOn ? `, checked ${formatUkDate(source.checkedOn)}` : ''}. {source.role}.
            </li>
          ))}
        </ul>
        <p>
          The file is <code>src/lib/monitoring/calibration.json</code>, written by <code>npm run monitor:calibration</code>{' '}
          at the end of the nightly refresh. {report.alert ? 'A threshold is crossed.' : 'No threshold is crossed.'} The
          alert job opens or updates one GitHub issue titled “Calibration drift monitor”, and a dry run prints that text
          without calling GitHub.
        </p>
      </section>
    </article>
  )
}
