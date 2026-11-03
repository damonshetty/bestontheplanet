import Link from 'next/link'

import type { ForecastCard, PredictionBoard } from '@/lib/predictions/board'

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function metric(value: number | null, digits = 3): string {
  return value == null ? '—' : value.toFixed(digits)
}

function percentOrDash(value: number | null): string {
  return value == null ? '—' : percent(value)
}

function verdict(card: ForecastCard): string {
  const ordered = [...card.outcomes].sort((a, b) => b.probability - a.probability)
  const unique = ordered.length < 2 || ordered[0].probability > ordered[1].probability + 1e-9
  if (!unique) return 'No unique favourite, so this is not counted as a hit.'
  return card.correct ? 'Favourite was right.' : 'Favourite was wrong.'
}

function Card({ card }: { card: ForecastCard }) {
  return (
    <li>
      <p>
        <strong>{card.fixture}</strong>
        {' · '}
        <Link href={`/${card.categorySlug}`}>{card.category}</Link>
        {' · '}
        {card.startsOn}
        {card.replay ? ' · replay' : ''}
      </p>
      <p className="meta">{card.model}</p>
      <p>
        {card.outcomes.map((outcome) => `${outcome.label} ${percent(outcome.probability)}`).join(' · ')}
      </p>
      {card.score ? <p>Predicted score: {card.score}</p> : null}
      {card.bands.length > 0 ? (
        <p className="meta">
          {card.bands
            .map((band) => {
              const point = band.rating == null ? 'unrated' : band.rating.toFixed(0)
              if (band.deviation == null || band.low == null || band.high == null) return `${band.person} ${point}`
              return `${band.person} ${point} ± ${band.deviation.toFixed(0)} (95% ${band.low.toFixed(0)}–${band.high.toFixed(0)})`
            })
            .join('; ')}
        </p>
      ) : null}
      {card.actual ? (
        <p>
          Actual: {card.actual}. {verdict(card)} Brier {metric(card.brier)}, log loss {metric(card.logLoss)}.
        </p>
      ) : null}
    </li>
  )
}

export function PredictionsBoard({ board }: { board: PredictionBoard }) {
  return (
    <>
      <h2>Track record</h2>
      {board.totals.n === 0 ? (
        <p className="empty">No evaluated predictions yet. A result has to be verified, with a second source, before a locked forecast is scored.</p>
      ) : (
        <>
          <p>
            {board.totals.n} evaluated forecast{board.totals.n === 1 ? '' : 's'}. Accuracy {percentOrDash(board.totals.accuracy)}. Mean
            multiclass Brier {metric(board.totals.brier)}. Mean log loss {metric(board.totals.logLoss)}. Accuracy is the share of
            forecasts whose single most likely outcome happened. A tie for most likely is not counted as a hit. This sample is the
            fictional demonstration, and a percentage on a short list is not a stable estimate.
          </p>
          <div className="scroll-x">
            <table className="weights">
              <thead>
                <tr>
                  <th>Bin</th>
                  <th>Forecasts</th>
                  <th>Mean probability</th>
                  <th>Hit rate</th>
                </tr>
              </thead>
              <tbody>
                {board.calibration.map((bucket) => (
                  <tr key={bucket.label}>
                    <td>{bucket.label}</td>
                    <td>{bucket.count}</td>
                    <td>{bucket.meanPredicted == null ? '—' : percent(bucket.meanPredicted)}</td>
                    <td>{bucket.observed == null ? '—' : percent(bucket.observed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="meta">Bins are the favourite’s probability. Empty bins are omitted. A calibrated model has a hit rate near the bin’s probability. This table will not look calibrated on a handful of fictional events.</p>
        </>
      )}

      <h2>Model versions</h2>
      {board.models.length === 0 ? (
        <p className="empty">No forecast models yet.</p>
      ) : (
        <div className="scroll-x">
          <table className="weights">
            <thead>
              <tr>
                <th>Sport</th>
                <th>Version</th>
                <th>Role</th>
                <th>N</th>
                <th>Accuracy</th>
                <th>Brier</th>
                <th>Log loss</th>
              </tr>
            </thead>
            <tbody>
              {board.models.map((model) => (
                <tr key={`${model.category}-${model.version}`}>
                  <td>
                    {model.category}
                    <div className="meta">{model.heldOut ?? 'No held-out figure stored.'}</div>
                  </td>
                  <td>{model.version}</td>
                  <td>{model.role}</td>
                  <td>{model.n}</td>
                  <td>{percentOrDash(model.accuracy)}</td>
                  <td>{metric(model.brier)}</td>
                  <td>{metric(model.logLoss)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Upcoming</h2>
      {board.upcoming.length === 0 ? (
        <p className="empty">No open fixtures.</p>
      ) : (
        <ul className="results">
          {board.upcoming.map((card) => (
            <Card key={card.id} card={card} />
          ))}
        </ul>
      )}

      <h2>Resolved replay</h2>
      {board.resolved.length === 0 ? (
        <p className="empty">No resolved fixtures.</p>
      ) : (
        <ul className="results">
          {board.resolved.map((card) => (
            <Card key={card.id} card={card} />
          ))}
        </ul>
      )}
    </>
  )
}
