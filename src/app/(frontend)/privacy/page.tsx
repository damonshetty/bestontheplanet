import Link from 'next/link'

import { operatorEmail, operatorName } from '@/lib/operator'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Privacy notice',
  description: 'How Best on the Planet handles information on this personal, non-commercial site.',
  path: '/privacy',
})

export default function PrivacyPage() {
  const name = operatorName()
  const email = operatorEmail()
  return (
    <article className="prose">
      <p className="kicker">Legal</p>
      <h1 className="page-title">Privacy notice</h1>
      <p>
        This is a personal, non-commercial website run by one person in the United Kingdom
        {name ? <> ({name})</> : null}. It does not run advertising, and it does not use analytics or
        third-party fonts.
      </p>
      <h2>What this site stores</h2>
      <p>
        The rankings are built from publicly licensed sports results (Lichess, CC0, and Cricsheet, ODC-By)
        and from the operator&apos;s own records. Public pages show names, results and sources that are
        already public.
      </p>
      <p>
        Quizzes and daily games do not ask for an account. A streak, a weekly call and the sound switch stay
        on your device only. Nothing there is sent to the server as a profile.
      </p>
      <p>
        Public forms for logging a result or proposing a category are switched off. If they are ever turned
        on, they will say what is kept before you send anything, and submissions will be checked by a person
        before they appear.
      </p>
      <p>
        The hosting company and the database provider will hold ordinary technical logs, such as a time and
        an IP address, as part of running a website. Those logs are not used to build a marketing profile.
      </p>
      <h2>Cookies</h2>
      <p>
        This site does not set advertising or analytics cookies. If your browser is asked to store a small
        preference on your device, it is only for features you use, such as a game setting.
      </p>
      <h2>Contact</h2>
      {email ? (
        <p>
          For a privacy question or a correction, email <a href={`mailto:${email}`}>{email}</a>
          {name ? <> and address it to {name}</> : null}.
        </p>
      ) : (
        <p>A public contact email will appear here before the site is opened to search engines.</p>
      )}
      <p>
        See also the <Link href="/about">about</Link> page and the <Link href="/terms">terms of use</Link>.
      </p>
    </article>
  )
}
