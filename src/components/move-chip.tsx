import { movementText } from '@/lib/format'

export function MoveChip({ label, movement }: { label: string | null; movement: number | null }) {
  if (!label) return <span className="chip move">Not computed</span>
  const text = movementText(label, movement)
  return (
    <span className={`chip move ${label}`}>
      <span aria-hidden="true">{label === 'up' ? '▲ ' : label === 'down' ? '▼ ' : ''}</span>
      {text}
    </span>
  )
}

export function matchReason(matchedOn: string): string | null {
  if (matchedOn === 'nickname') return 'Matched a nickname'
  if (matchedOn === 'country') return 'Matched the country'
  if (matchedOn === 'sport') return 'Matched the sport'
  return null
}
