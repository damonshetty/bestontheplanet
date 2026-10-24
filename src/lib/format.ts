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
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
  return dateFormat.format(new Date(Date.UTC(year, month - 1, day, 12)))
}

const shortFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'short',
})

export function formatShortUk(iso: string): string {
  const [year, month, day] = iso.slice(0, 10).split('-').map(Number)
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
