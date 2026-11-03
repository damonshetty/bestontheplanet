import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export type SubmissionInput = {
  category: string
  eventName: string
  eventDate: string
  players: string[]
  score: string
  sourceUrl: string
  contributorName: string
  contributorEmail: string
  adultConfirmed: boolean
}

export type FieldErrors = Partial<Record<keyof SubmissionInput | 'form', string>>

const MAX = { eventName: 120, player: 80, score: 60, name: 40, email: 120 }

function clean(value: FormDataEntryValue | null | undefined, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

export function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname.includes('.') && !/^(localhost|127\.|10\.|192\.168\.)/.test(url.hostname)
  } catch {
    return false
  }
}

/** Parses and checks the form. Returns either clean input or errors per field, in plain English. */
export function parseSubmission(form: FormData, today: string, allowedCategories: string[]): { input?: SubmissionInput; errors: FieldErrors } {
  const players = form
    .getAll('player')
    .map((p) => clean(p, MAX.player))
    .filter(Boolean)
  const input: SubmissionInput = {
    category: clean(form.get('category'), 60),
    eventName: clean(form.get('eventName'), MAX.eventName),
    eventDate: clean(form.get('eventDate'), 10),
    players,
    score: clean(form.get('score'), MAX.score),
    sourceUrl: clean(form.get('sourceUrl'), 500),
    contributorName: clean(form.get('contributorName'), MAX.name),
    contributorEmail: clean(form.get('contributorEmail'), MAX.email).toLowerCase(),
    adultConfirmed: form.get('adultConfirmed') === 'yes',
  }
  const errors: FieldErrors = {}
  if (!allowedCategories.includes(input.category)) errors.category = 'Pick a sport from the list.'
  if (input.eventName.length < 3) errors.eventName = 'Give the event name.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.eventDate) || Number.isNaN(Date.parse(input.eventDate))) errors.eventDate = 'Give the date the result happened.'
  else if (input.eventDate > today) errors.eventDate = 'The date cannot be in the future.'
  else if (input.eventDate < '2000-01-01') errors.eventDate = 'Only results from 2000 onwards.'
  if (players.length < 2) errors.players = 'Give at least two players.'
  else if (new Set(players.map((p) => p.toLowerCase())).size !== players.length) errors.players = 'Each player only once.'
  if (!input.score) errors.score = 'Give the score or finishing positions.'
  if (!isHttpsUrl(input.sourceUrl)) errors.sourceUrl = 'A source link is required: a full https:// address of the page showing this result.'
  if (input.contributorName.length < 2) errors.contributorName = 'Give a name to be credited by.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contributorEmail)) errors.contributorEmail = 'Give an email address. It is never shown.'
  if (!input.adultConfirmed) errors.adultConfirmed = 'You must be 18 or over to send results.'
  return Object.keys(errors).length ? { errors } : { input, errors }
}

/** Spam traps: an invisible field people never fill, and a signed form-load time. */
export function signStamp(secret: string, issuedAt: number): string {
  const mac = createHmac('sha256', secret).update(`form:${issuedAt}`).digest('hex').slice(0, 32)
  return `${issuedAt}.${mac}`
}

export function spamReason(form: FormData, secret: string, now: number): string | null {
  if (clean(form.get('website'), 200)) return 'honeypot'
  const stamp = clean(form.get('stamp'), 80)
  const [issued, mac] = stamp.split('.')
  const issuedAt = Number(issued)
  if (!issued || !mac || !Number.isFinite(issuedAt)) return 'no-stamp'
  const expected = signStamp(secret, issuedAt).split('.')[1]
  if (expected.length !== mac.length || !timingSafeEqual(Buffer.from(expected), Buffer.from(mac))) return 'bad-stamp'
  if (now - issuedAt < 4_000) return 'too-fast'
  if (now - issuedAt > 2 * 60 * 60 * 1000) return 'expired'
  return null
}

/** One-way hash of the address so we can rate limit without storing IPs. The salt changes daily. */
export function ipHash(secret: string, ip: string, day: string): string {
  return createHash('sha256').update(`${secret}|${day}|${ip}`).digest('hex').slice(0, 24)
}

/** PLACEHOLDER limits per hashed IP. */
export const RATE_LIMITS = { perHour: 5, perDay: 20 }
/** PLACEHOLDER: category proposals are rarer, so the limit is lower. */
export const PROPOSAL_RATE_LIMITS = { perHour: 2, perDay: 5 }

export function rateLimited(recent: { createdAt: string }[], now: number, limits: { perHour: number; perDay: number } = RATE_LIMITS): boolean {
  const hour = recent.filter((r) => now - Date.parse(r.createdAt) < 3_600_000).length
  const day = recent.filter((r) => now - Date.parse(r.createdAt) < 86_400_000).length
  return hour >= limits.perHour || day >= limits.perDay
}

/**
 * How long a rejected submission is kept before it is deleted. PLACEHOLDER: [RETENTION TBC, Damon].
 * Accepted ones stay, because they are the source of a published result.
 */
export const REJECTED_RETENTION = { days: 30, label: '[RETENTION TBC]' } as const

/** Rejected submissions older than the retention period, by when they were last changed (when they were rejected). */
export function dueForDeletion<T extends { status: string; updatedAt: string }>(rows: T[], now: number, days: number = REJECTED_RETENTION.days): T[] {
  return rows.filter((r) => r.status === 'rejected' && now - Date.parse(r.updatedAt) > days * 86_400_000)
}
