import Link from 'next/link'

import { enabledSportSlugs } from '@/lib/sports'

const NAMES: Record<string, string> = { chess: 'Chess', cricket: 'Cricket', snooker: 'Snooker', darts: 'Darts', 'formula-1': 'Formula 1' }

export default function NotFound() {
  const enabled = enabledSportSlugs()
  const sports = enabled === 'all' ? Object.keys(NAMES) : enabled.filter((slug) => NAMES[slug])
  return (
    <article className="prose">
      <p className="kicker">Not found</p>
      <h1 className="page-title">Page not found</h1>
      <p>There is no page at this address. It may have been mistyped, or it belongs to a part of the site that is switched off.</p>
      <ul className="plain-links">
        <li>
          <Link href="/">Home: who is best right now</Link>
        </li>
        {sports.map((slug) => (
          <li key={slug}>
            <Link href={`/${slug}`}>{NAMES[slug]} ranking</Link>
          </li>
        ))}
        <li>
          <Link href="/methodology">How the score works</Link>
        </li>
      </ul>
    </article>
  )
}
