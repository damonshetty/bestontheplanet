import Link from 'next/link'

import { ForecastDisclaimer } from '@/components/forecast-disclaimer'
import { count, fixed } from '@/lib/forecasts/public'
import { formatUkDate } from '@/lib/format'
import { type ShadowLedger, type SportLeaderboard, type WindowScore } from '@/lib/shadow/ledger'
import { SHADOW_LEDGER } from '@/lib/shadow/committed'
import { pageMetadata } from '@/lib/seo'

const ledger = SHADOW_LEDGER

export const metadata = pageMetadata({
  title: 'Shadow leaderboard: champion and challenger',
  description: 'Shadow logistic challenger forecasts scored beside the locked champion on log loss and Brier score.',
  path: '/calibration',
  indexable: false,
})

const WINDOW_LABEL: Record<WindowScore['window'], string> = {
  all: 'All paired',
  'last-30': 'Last 30',
  'last-90': 'Last 90',
}

const STATUS_LABEL: Record<string, string> = {
  'insufficient-sample': 'Not enough resolved forecasts yet',
  'not-eligible': 'Not eligible',
  'eligible-awaiting-sign-off': 'Eligible, waiting for a human sign-off',
}

function signed(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return (value > 0 ? '+' : '') + value.toFixed(4)
}

function SportSection({ board }: { board: SportLeaderboard }) {
  const gate = board.gate
  return (
    <section className="forecast-section">
      <h2>{board.sport === 'cricket' ? 'Cricket' : 'Chess'}</h2>
      <p>
        Champion <code>{board.championId}</code> against challenger <code>{board.challengerId}</code>.{' '}
        {count(board.shadowLocked)} shadow {board.shadowLocked === 1 ? 'forecast is' : 'forecasts are'} locked,{' '}
        {count(board.awaitingResult)} waiting for a result, and {count(board.skipped)} earlier{' '}
        {board.skipped === 1 ? 'fixture was' : 'fixtures were'} left out because they had started before shadow forecasts
        began.
      </p>
      <div className="scroll-x">
        <table className="stat-table forecast-summary-table">
          <caption>
            Log loss and Brier score on the same resolved fixtures. Lower is better. A gain is the champion minus the
            challenger, so a positive gain favours the challenger.
          </caption>
          <thead>
            <tr>
              <th scope="col">Window</th>
              <th scope="col" className="num">Sample size</th>
              <th scope="col">Complete</th>
              <th scope="col" className="num">Champion log loss</th>
              <th scope="col" className="num">Challenger log loss</th>
              <th scope="col" className="num">Log loss gain</th>
              <th scope="col" className="num">Champion Brier</th>
              <th scope="col" className="num">Challenger Brier</th>
              <th scope="col" className="num">Brier gain</th>
            </tr>
          </thead>
          <tbody>
            {board.windows.map((window) => (
              <tr key={window.window}>
                <th scope="row">{WINDOW_LABEL[window.window]}</th>
                <td className="num">{count(window.n)}</td>
                <td>{window.complete ? 'Yes' : 'No'}</td>
                <td className="num">{fixed(window.champion.logLoss, 4)}</td>
                <td className="num">{fixed(window.challenger.logLoss, 4)}</td>
                <td className="num">{signed(window.logLossGain)}</td>
                <td className="num">{fixed(window.champion.brier, 4)}</td>
                <td className="num">{fixed(window.challenger.brier, 4)}</td>
                <td className="num">{signed(window.brierGain)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Calibration</h3>
      <div className="scroll-x">
        <table className="stat-table forecast-summary-table">
          <caption>
            {board.calibration.bins} Only bins with at least one forecast for either model are listed.
          </caption>
          <thead>
            <tr>
              <th scope="col">Favourite probability</th>
              <th scope="col" className="num">Champion forecasts</th>
              <th scope="col" className="num">Champion mean predicted</th>
              <th scope="col" className="num">Champion observed</th>
              <th scope="col" className="num">Challenger forecasts</th>
              <th scope="col" className="num">Challenger mean predicted</th>
              <th scope="col" className="num">Challenger observed</th>
            </tr>
          </thead>
          <tbody>
            {board.calibration.champion.map((bin, index) => {
              const other = board.calibration.challenger[index]
              if (bin.count === 0 && (!other || other.count === 0)) return null
              return (
                <tr key={bin.label}>
                  <th scope="row">{bin.label}</th>
                  <td className="num">{count(bin.count)}</td>
                  <td className="num">{fixed(bin.meanPredicted, 3)}</td>
                  <td className="num">{fixed(bin.observed, 3)}</td>
                  <td className="num">{count(other?.count ?? 0)}</td>
                  <td className="num">{fixed(other?.meanPredicted, 3)}</td>
                  <td className="num">{fixed(other?.observed, 3)}</td>
                </tr>
              )
            })}
            {board.windows[0].n === 0 ? (
              <tr>
                <td colSpan={7}>No paired shadow forecast has a result yet.</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <h3>Promotion readiness</h3>
      <p>
        <strong>{STATUS_LABEL[gate.status] ?? gate.status}.</strong> {gate.reason}
      </p>
      <p>
        Sample {count(gate.n)} of at least {count(gate.minSample)}. Log loss gain {signed(gate.logLossGain)}, bar{' '}
        {gate.bar.toFixed(2)}.{' '}
        {gate.signOff
          ? 'Latest sign-off: ' + gate.signOff.decision + ' by ' + gate.signOff.by + ' on ' + formatUkDate(gate.signOff.at) + '.'
          : 'No human sign-off is recorded.'}{' '}
        Promotion is manual only. This page and the nightly job never promote a model.
      </p>
    </section>
  )
}

export default function ShadowLeaderboardPage() {
  const open = ledger.forecasts
    .filter((forecast) => !ledger.scores.some((score) => score.fixtureId === forecast.fixtureId))
    .sort((left, right) => left.startsAt.localeCompare(right.startsAt))
  return (
    <article>
      <p className="kicker">Forecasts · shadow leaderboard</p>
      <h1 className="page-title">Shadow leaderboard: champion and challenger</h1>
      <ForecastDisclaimer />
      <section className="forecast-section prose">
        <h2>What this page shows</h2>
        <p>
          The official forecast for every fixture is the champion’s locked forecast. A logistic regression challenger
          writes a shadow forecast beside it before the start. Shadow forecasts are never shown as the official forecast
          and never replace a locked one. Once a result is in, both are scored on log loss and Brier score over the same
          fixtures.
        </p>
        <p>
          Last updated {formatUkDate(ledger.updatedAt)}. See also{' '}
          <Link href="/methodology/calibration">forecast calibration and drift</Link> and{' '}
          <Link href="/predictions">forecasts and the track record</Link>.
        </p>
      </section>

      {ledger.leaderboard.map((board) => (
        <SportSection key={board.sport} board={board} />
      ))}

      <section className="forecast-section">
        <h2>Locked shadow forecasts waiting for a result</h2>
        <div className="scroll-x">
          <table className="stat-table forecast-summary-table">
            <caption>Shadow forecasts only. The official forecast is the champion’s locked forecast.</caption>
            <thead>
              <tr>
                <th scope="col">Fixture</th>
                <th scope="col">Sport</th>
                <th scope="col">Starts</th>
                <th scope="col">Shadow locked</th>
                <th scope="col">Challenger probabilities</th>
              </tr>
            </thead>
            <tbody>
              {open.length === 0 ? (
                <tr>
                  <td colSpan={5}>No shadow forecast is waiting for a result.</td>
                </tr>
              ) : (
                open.map((forecast) => (
                  <tr key={forecast.id}>
                    <th scope="row">{forecast.fixtureId}</th>
                    <td>{forecast.sport}</td>
                    <td>{formatUkDate(forecast.startsAt)}</td>
                    <td>{formatUkDate(forecast.shadowLockedAt)}</td>
                    <td>
                      {forecast.probabilities
                        .map((outcome) => outcome.id + ' ' + (outcome.probability * 100).toFixed(1) + '%')
                        .join(', ')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="forecast-section prose">
        <h2>Decision history</h2>
        <p>{ledger.rules.gate}</p>
        {ledger.decisions.length === 0 ? (
          <p>No decisions are recorded yet.</p>
        ) : (
          <div className="scroll-x">
            <table className="stat-table forecast-summary-table">
              <caption>Every gate change and every human sign-off. Nothing here promotes a model.</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Sport</th>
                  <th scope="col">Entry</th>
                  <th scope="col" className="num">Sample</th>
                  <th scope="col" className="num">Log loss gain</th>
                  <th scope="col">Note</th>
                </tr>
              </thead>
              <tbody>
                {ledger.decisions.map((entry, index) => (
                  <tr key={index}>
                    <td>{formatUkDate(entry.at)}</td>
                    <td>{entry.sport}</td>
                    <td>
                      {entry.kind === 'sign-off'
                        ? 'Sign-off: ' + entry.decision + ' by ' + entry.by
                        : 'Gate: ' + (entry.from ?? 'none') + ' to ' + entry.to}
                    </td>
                    <td className="num">{count(entry.n)}</td>
                    <td className="num">{signed(entry.logLossGain)}</td>
                    <td>{entry.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p>
          The shadow leaderboard data file is written by the nightly refresh. A sign-off is recorded with{' '}
          <code>npm run shadow:sign-off</code> and committed by a person.
        </p>
      </section>
    </article>
  )
}
