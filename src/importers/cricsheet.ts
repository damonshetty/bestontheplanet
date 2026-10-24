import { CRICSHEET_CREDIT } from './policy'
import type { PendingResultDraft } from './types'

/**
 * Reads a Cricsheet match JSON file (theirs is the source of the figures).
 * Drafts stay pending. They do not count until a second official source is added
 * and a person marks the result verified. Bowling is not imported in this slice.
 */

type Delivery = {
  batter?: string
  runs?: { batter?: number }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseCricsheetMatch(document: unknown, sourceUrl: string): PendingResultDraft[] {
  if (!isRecord(document) || !isRecord(document.info)) {
    throw new Error('Cricsheet file is missing info.')
  }
  const info = document.info
  const dates = Array.isArray(info.dates) ? info.dates : []
  const eventDate = typeof dates[0] === 'string' ? dates[0] : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    throw new Error('Cricsheet file is missing a match date.')
  }
  const event = isRecord(info.event) && typeof info.event.name === 'string' ? info.event.name : 'Cricsheet match'
  const teams = Array.isArray(info.teams) ? info.teams.filter((team): team is string => typeof team === 'string') : []
  const eventName = teams.length === 2 ? `${teams[0]} v ${teams[1]} (${event})` : event

  const runs = new Map<string, number>()
  const innings = Array.isArray(document.innings) ? document.innings : []
  for (const inning of innings) {
    if (!isRecord(inning) || !Array.isArray(inning.overs)) continue
    for (const over of inning.overs) {
      if (!isRecord(over) || !Array.isArray(over.deliveries)) continue
      for (const delivery of over.deliveries) {
        if (!isRecord(delivery)) continue
        const ball = delivery as Delivery
        if (!ball.batter) continue
        const scored = typeof ball.runs?.batter === 'number' ? ball.runs.batter : 0
        runs.set(ball.batter, (runs.get(ball.batter) ?? 0) + scored)
      }
    }
  }

  const ordered = [...runs.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  return ordered.map(([personName, score], index) => ({
    personName,
    eventName,
    eventDate,
    eventTier: 3,
    position: index + 1,
    score,
    sourceUrl,
    credit: CRICSHEET_CREDIT,
    status: 'pending' as const,
  }))
}
