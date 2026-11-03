/**
 * Turns a Glicko-2 rating deviation into a confidence reading.
 *
 * The published draft caps deviation at 350 and starts a new player there.
 * A full meter is a deviation of 0. An empty meter is the cap. The words are
 * bands on that scale so colour is never the only signal.
 */

export type ConfidenceLevel = 'high' | 'fair' | 'low'

export type ConfidenceReading = {
  level: ConfidenceLevel
  label: 'High' | 'Fair' | 'Low'
  /** 100 when the deviation is 0, 0 when it sits on the published cap. */
  percent: number
  deviation: number
}

export function confidenceFromDeviation(
  deviation: number | null,
  maxDeviation = 350,
): ConfidenceReading | null {
  if (deviation == null || !Number.isFinite(deviation) || deviation < 0) return null
  const cap = Number.isFinite(maxDeviation) && maxDeviation > 0 ? maxDeviation : 350
  const percent = Math.round((1 - Math.min(deviation, cap) / cap) * 100)
  const level: ConfidenceLevel = percent >= 70 ? 'high' : percent >= 40 ? 'fair' : 'low'
  const label = level === 'high' ? 'High' : level === 'fair' ? 'Fair' : 'Low'
  return { level, label, percent, deviation }
}
