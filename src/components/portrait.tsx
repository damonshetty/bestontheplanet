import { initials } from '@/lib/text'

/** Accessible name for the initials figure. Not a photograph, and not called a plate. */
export function portraitCaption(name: string): string {
  return `Initials of ${name}`
}

export function Portrait({
  name,
  texture,
  caption,
}: {
  name: string
  texture: string
  caption?: string
}) {
  return (
    <figure className={`portrait ${texture}`}>
      <span className="portrait-initials" aria-hidden="true">
        {initials(name)}
      </span>
      <figcaption>{caption ?? portraitCaption(name)}</figcaption>
    </figure>
  )
}
