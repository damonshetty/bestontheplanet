import Link from 'next/link'

import { formatUkDate } from '@/lib/format'
import { OFFICIAL_SPORTS, officialList } from '@/lib/official/load'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Form vs official ranking',
  description: 'Current form next to the official ranking in snooker, darts, cricket, Formula 1 and chess.',
  path: '/form-vs-official',
})

const NAMES: Record<string, string> = {
  snooker: 'Snooker',
  darts: 'Darts',
  cricket: 'Cricket',
  'formula-1': 'Formula 1',
  chess: 'Chess',
}

export default function FormVsOfficialIndex() {
  return (
    <article className="prose wide-prose">
      <h1 className="page-title">Form vs official ranking</h1>
      <p className="intro">Who is best right now on form, next to who is top of the official list.</p>
      <p className="flag demo">Test data. The official ranks used on these pages are invented until real figures are checked.</p>
      <ul className="plain-links">
        {OFFICIAL_SPORTS.map((slug) => {
          const list = officialList(slug)
          return (
            <li key={slug}>
              <Link href={`/form-vs-official/${slug}`}>{NAMES[slug]}</Link>
              {list ? <span className="meta"> · against {list.body}, {formatUkDate(list.asOf)}</span> : null}
            </li>
          )
        })}
      </ul>
    </article>
  )
}
