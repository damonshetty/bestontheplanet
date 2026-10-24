/** Mean Gregorian month length. Window and half-life use this so a date is reproducible. */
export const DAYS_PER_MONTH = 30.4375

export function parseUtcDate(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  if (!match) {
    throw new Error(`Expected a calendar date (YYYY-MM-DD), received "${iso}".`)
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return Date.UTC(year, month - 1, day)
}

/** Whole days from earlier to later. Positive when later is after earlier. */
export function daysBetween(earlier: string, later: string): number {
  return (parseUtcDate(later) - parseUtcDate(earlier)) / 86_400_000
}

export function monthsToDays(months: number): number {
  return months * DAYS_PER_MONTH
}

/** Exponential half-life. Age 0 weighs 1. Age equal to the half-life weighs 0.5. */
export function recencyWeight(ageDays: number, halfLifeDays: number): number {
  if (halfLifeDays <= 0) {
    throw new Error('Half-life must be greater than zero.')
  }
  if (ageDays <= 0) return 1
  return 0.5 ** (ageDays / halfLifeDays)
}
