import { initials } from '@/lib/text'

export function Portrait({
  name,
  texture,
  caption,
  decorative = false,
}: {
  name: string
  texture: string
  caption?: string
  /** Initials are not a name. Hide the figure from the accessibility tree. */
  decorative?: boolean
}) {
  if (decorative) {
    return (
      <figure className={`portrait ${texture}`} aria-hidden="true">
        <span className="portrait-initials">{initials(name)}</span>
      </figure>
    )
  }
  return (
    <figure className={`portrait ${texture}`}>
      <span className="portrait-initials" aria-hidden="true">
        {initials(name)}
      </span>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  )
}
