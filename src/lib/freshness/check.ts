import { ukDay } from '../format'

/** PLACEHOLDER (FRESHNESS_DAYS): days after a scheduled event before a missing result is flagged. 14 is a guess; Damon to set it. */
export const DEFAULT_STALE_DAYS = 14

export type ScheduledEvent = { id: string; name: string; category: string; date: string; isDemo?: boolean }
export type LoggedResult = { eventId: string; category: string }
export type LinkCheck = { url: string; status: number | null; error?: string }

export type FreshnessIssue =
  | { kind: 'missed-event'; category: string; event: string; date: string; daysSince: number }
  | { kind: 'dead-link'; url: string; detail: string }

export function staleDaysFrom(env: Record<string, string | undefined>): number {
  const raw = Number(env.FRESHNESS_DAYS)
  return Number.isInteger(raw) && raw > 0 && raw <= 365 ? raw : DEFAULT_STALE_DAYS
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.floor((Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000)
}

/** A link is dead on a 404/410, any 5xx, or a network error. 401/403/429 often mean a bot block, so they are not counted. */
export function isDeadLink(check: LinkCheck): boolean {
  if (check.status == null) return true
  return check.status === 404 || check.status === 410 || check.status >= 500
}

export function freshnessIssues(input: {
  today: string
  staleDays: number
  events: ScheduledEvent[]
  results: LoggedResult[]
  links?: LinkCheck[]
}): FreshnessIssue[] {
  const logged = new Set(input.results.map((result) => result.eventId))
  const issues: FreshnessIssue[] = []
  for (const event of input.events) {
    const daysSince = daysBetween(event.date, input.today)
    if (daysSince > input.staleDays && !logged.has(event.id)) {
      issues.push({ kind: 'missed-event', category: event.category, event: event.name, date: ukDay(event.date) ?? event.date.slice(0, 10), daysSince })
    }
  }
  for (const link of input.links ?? []) {
    if (isDeadLink(link)) issues.push({ kind: 'dead-link', url: link.url, detail: link.error ?? `HTTP ${link.status}` })
  }
  return issues.sort((a, b) => a.kind.localeCompare(b.kind))
}

export function freshnessReport(today: string, staleDays: number, issues: FreshnessIssue[]): string {
  const lines = [`# Results freshness check, ${today}`, '', `Flag after ${staleDays} ${staleDays === 1 ? "day" : "days"} with no logged result (FRESHNESS_DAYS${staleDays === DEFAULT_STALE_DAYS ? ", placeholder default" : ""}).`, '']
  if (!issues.length) return [...lines, 'All clear.'].join('\n')
  const missed = issues.filter((i) => i.kind === 'missed-event')
  const dead = issues.filter((i) => i.kind === 'dead-link')
  if (missed.length) {
    lines.push('## Events with no logged result', '')
    for (const i of missed) if (i.kind === 'missed-event') lines.push(`- ${i.category}: ${i.event} (${i.date}, ${i.daysSince} days ago)`)
    lines.push('')
  }
  if (dead.length) {
    lines.push('## Dead source links', '')
    for (const i of dead) if (i.kind === 'dead-link') lines.push(`- ${i.url} (${i.detail})`)
  }
  return lines.join('\n')
}
