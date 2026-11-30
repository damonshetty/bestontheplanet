/**
 * Lighthouse's mobile Slow 4G preset.
 * downloadThroughputKbps = 1.6 * 1024 * 0.9, upload = 750 * 0.9, rtt 150ms.
 * CDP wants bytes per second.
 */
export const SLOW_4G = {
  offline: false,
  latency: 150,
  downloadThroughput: Math.round((1.6 * 1024 * 0.9 * 1024) / 8),
  uploadThroughput: Math.round((750 * 0.9 * 1024) / 8),
}

export type RecruiterStop = {
  path: string
  name: string
  /** Required on this branch. Architecture and the scorecard are required once they return 200. */
  required: boolean
}

export const RECRUITER_STOPS: RecruiterStop[] = [
  { path: '/', name: 'Home', required: true },
  { path: '/cricket', name: 'Cricket', required: true },
  { path: '/chess', name: 'Chess', required: true },
  { path: '/about', name: 'About', required: true },
  { path: '/methodology', name: 'Method', required: true },
  { path: '/compare', name: 'Compare', required: true },
  { path: '/architecture', name: 'Architecture', required: false },
  { path: '/scorecard', name: 'Scorecard', required: false },
]

const PLAIN = /[A-Za-z]{3}/

export function plainHeading(text: string): boolean {
  const trimmed = text.replace(/\s+/g, ' ').trim()
  return trimmed.length >= 8 && PLAIN.test(trimmed) && !/[{}<>]|undefined|lorem ipsum/i.test(trimmed)
}
