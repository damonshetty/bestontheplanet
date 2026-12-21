import type { ReactNode } from 'react'

export const BRIER_SCORE_DEFINITION =
  'Average closeness of the predicted probabilities to what actually happened (lower is better; 0 is perfect).'

export const LOG_LOSS_DEFINITION =
  'Probability error that punishes confident wrong calls much more heavily (lower is better).'

type ScoreMetric = 'brier' | 'logLoss'

const COPY: Record<ScoreMetric, { definition: string }> = {
  brier: { definition: BRIER_SCORE_DEFINITION },
  logLoss: { definition: LOG_LOSS_DEFINITION },
}

/** Column heading with a short definition under the label. */
export function ScoreMetricHeading({
  metric,
  label,
  note,
}: {
  metric: ScoreMetric
  label: string
  note?: ReactNode
}) {
  return (
    <span className="score-metric">
      <span className="score-metric-label">{label}</span>
      <span className="score-metric-def">{COPY[metric].definition}</span>
      {note ? <span className="stat-note">{note}</span> : null}
    </span>
  )
}
