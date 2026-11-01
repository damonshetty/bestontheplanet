import { confidenceFromDeviation } from '@/lib/confidence'

export function ConfidenceMeter({
  deviation,
  ratingLow,
  ratingHigh,
  compact = false,
}: {
  deviation: number | null
  ratingLow?: number | null
  ratingHigh?: number | null
  compact?: boolean
}) {
  const reading = confidenceFromDeviation(deviation)
  if (!reading) return <span className="confidence confidence-unknown">Confidence not stored</span>

  const band =
    !compact && ratingLow != null && ratingHigh != null
      ? `95% band ${Math.round(ratingLow)}–${Math.round(ratingHigh)}`
      : null

  return (
    <span className={`confidence confidence-${reading.level}`}>
      <span className="confidence-label">{reading.label}</span>
      <span className="confidence-track" aria-hidden="true">
        <span className="confidence-fill" style={{ width: `${reading.percent}%` }} />
      </span>
      {compact ? (
        <span className="sr-only">
          {' '}
          confidence. Rating deviation {Math.round(reading.deviation)} of 350.
        </span>
      ) : (
        <span className="confidence-detail">
          Deviation {Math.round(reading.deviation)} of 350
          {band ? ` · ${band}` : ''}
        </span>
      )}
    </span>
  )
}
