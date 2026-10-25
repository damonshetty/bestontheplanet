import { initials } from '@/lib/text'

export function Portrait({
  name,
  texture,
  caption,
}: {
  name: string
  texture: string
  caption: string
}) {
  return (
    <figure className={`portrait ${texture}`}>
      <span className="portrait-initials" aria-hidden="true">
        {initials(name)}
      </span>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}
