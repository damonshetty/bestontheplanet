import { READONLY_MESSAGE } from '@/lib/readonly'

export function ReadonlyNotice({ title = 'Turned off in read-only mode' }: { title?: string }) {
  return (
    <div className="flag">
      <h2 className="readonly-title">{title}</h2>
      <p>{READONLY_MESSAGE}</p>
    </div>
  )
}
