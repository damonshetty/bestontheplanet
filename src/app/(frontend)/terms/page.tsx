import Link from 'next/link'

import { operatorEmail, operatorName } from '@/lib/operator'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Terms of use',
  description: 'Terms for using Best on the Planet, a personal unofficial ranking site.',
  path: '/terms',
})

export default function TermsPage() {
  const name = operatorName()
  const email = operatorEmail()
  return (
    <article className="prose">
      <p className="kicker">Legal</p>
      <h1 className="page-title">Terms of use</h1>
      <p>
        Best on the Planet is a personal, non-commercial project
        {name ? <> run by {name}</> : null} in the United Kingdom. These terms are a simple statement of
        what the site is, and is not.
      </p>
      <h2>Unofficial rankings</h2>
      <p>
        The lists are unofficial current-form rankings produced by a published method. They are not official
        rankings, not betting advice, and not a comment on anyone&apos;s character. The site is not
        affiliated with or endorsed by any governing body, tour, league, club, prize committee or person
        featured.
      </p>
      <p>
        A place in a list can change when new results are added or when the method is updated. The method in
        force is the one on the <Link href="/methodology">methodology</Link> page and in the{' '}
        <Link href="/changelog">changelog</Link>.
      </p>
      <h2>Sources</h2>
      <p>
        Chess games used in the public ranking come from Lichess broadcasts, published under CC0. Cricket
        figures come from Cricsheet and are used under the Open Data Commons Attribution Licence (ODC-By).
        Credit for those sources appears with the data and on the about page.
      </p>
      <h2>Using the site</h2>
      <p>
        You may read the pages for your own information. You may not scrape the site in a way that overloads
        it, copy the lists and present them as official, or use the name or layout to imply an endorsement
        that does not exist.
      </p>
      <p>
        The site is provided as is, without a warranty. The operator is not liable for decisions you take
        from a ranking, a quiz or a game.
      </p>
      <h2>Contact</h2>
      {email ? (
        <p>
          Questions can be sent to <a href={`mailto:${email}`}>{email}</a>. These terms are governed by the
          law of England and Wales.
        </p>
      ) : (
        <p>
          A public contact email will appear here before the site is opened to search engines. These terms
          are governed by the law of England and Wales.
        </p>
      )}
      <p>
        See also the <Link href="/about">about</Link> page and the <Link href="/privacy">privacy notice</Link>.
      </p>
    </article>
  )
}
