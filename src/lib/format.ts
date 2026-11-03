const dateFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
})

const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export function formatUkDate(iso: string): string {
  const [year, month, day] = (ukDay(iso) ?? iso.slice(0, 10)).split('-').map(Number)
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day, 12)))
}

const shortFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'short',
})

export function formatShortUk(iso: string): string {
  const [year, month, day] = (ukDay(iso) ?? iso.slice(0, 10)).split('-').map(Number)
  if (!year || !month || !day) return iso
  return shortFormat.format(new Date(Date.UTC(year, month - 1, day, 12)))
}

export function formatUkDateTime(iso: string): string {
  return `${dateTimeFormat.format(new Date(iso))} UK time`
}

export function movementText(label: string, movement: number | null): string {
  if (label === 'new') return 'New'
  if (label === 'unchanged' || movement === 0) return 'No change'
  if (label === 'up' && movement) return `Up ${movement}`
  if (label === 'down' && movement) return `Down ${Math.abs(movement)}`
  return 'Unranked'
}

const ukDayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' })

/** The UK calendar day of a stored timestamp. Payload saves date-only values as UK midnight, which is 23:00 UTC the day before in summer, so slicing the ISO string is a day out. */
export function ukDay(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : ukDayFormat.format(value)
  if (typeof value !== 'string' || !value) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const at = new Date(value)
  if (Number.isNaN(at.getTime())) return null
  return ukDayFormat.format(at)
}

/** Today's date in the UK, not in UTC. */
export function ukToday(now: number = Date.now()): string {
  return ukDayFormat.format(new Date(now))
}
