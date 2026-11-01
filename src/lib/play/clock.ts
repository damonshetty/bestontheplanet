import { parseUtcDate } from '../scoring/dates'

/** Calendar date in Europe/London, so a puzzle rolls over with the UK day. */
export function ukDateISO(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = parts.find((part) => part.type === 'year')?.value
  const month = parts.find((part) => part.type === 'month')?.value
  const day = parts.find((part) => part.type === 'day')?.value
  if (!year || !month || !day) throw new Error('Could not read the UK date.')
  return `${year}-${month}-${day}`
}

export function addDays(isoDate: string, days: number): string {
  const date = new Date(parseUtcDate(isoDate))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Monday is 1, Sunday is 7. */
export function isoWeekday(isoDate: string): number {
  const day = new Date(parseUtcDate(isoDate)).getUTCDay()
  return day === 0 ? 7 : day
}

/** ISO week of the UK calendar date, using the Thursday rule. */
export function isoWeekKey(isoDate: string): string {
  const date = new Date(parseUtcDate(isoDate))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - day)
  const isoYear = date.getUTCFullYear()
  const yearStart = Date.UTC(isoYear, 0, 1)
  const dayNumber = (date.getTime() - yearStart) / 86_400_000 + 1
  const week = Math.ceil(dayNumber / 7)
  return `${isoYear}-W${String(week).padStart(2, '0')}`
}

export function ukWeekRange(isoDate: string): { key: string; start: string; end: string } {
  const start = addDays(isoDate, 1 - isoWeekday(isoDate))
  return { key: isoWeekKey(isoDate), start, end: addDays(start, 6) }
}

/** Previous UK week through the week that contains the day 14 days ahead. */
export function callWindow(today: string): { from: string; to: string } {
  const current = ukWeekRange(today)
  const previous = ukWeekRange(addDays(current.start, -1))
  const ahead = ukWeekRange(addDays(today, 14))
  return { from: previous.start, to: ahead.end }
}

export function inCallWindow(startsOn: string, today: string): boolean {
  const window = callWindow(today)
  return startsOn >= window.from && startsOn <= window.to
}
