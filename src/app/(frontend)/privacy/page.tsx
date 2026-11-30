import Link from 'next/link'

import {
  CONSENT_STORAGE_KEY,
  PUBLIC_GA_MEASUREMENT_ID,
  WAIT_FOR_UPDATE_MS,
  gaCookieNames,
  measurementId,
} from '@/lib/analytics/ga'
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
  const configuredId = measurementId()
  const documentedId = configuredId ?? PUBLIC_GA_MEASUREMENT_ID
  const cookies = gaCookieNames(documentedId)
  return (
    <article className="prose">
      <p className="kicker">Legal</p>
      <h1 className="page-title">Privacy notice</h1>
      <p>
        This is a personal, non-commercial website run by one person in the United Kingdom
        {name ? <> ({name})</> : null}. It does not run advertising, and it does not use third-party fonts.
        Fonts are files shipped with the site. Google Analytics 4 is optional and does not run until you
        accept.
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
      <h2>Cookies and analytics</h2>
      <p>
        Google Analytics 4 counts visits and shows which pages are read. It is not used for advertising. The
        site loads the Google tag, gtag.js, directly. It does not use Google Tag Manager.
        {configuredId ? (
          <>
            {' '}
            The measurement ID is <code>{configuredId}</code>.
          </>
        ) : (
          <>
            {' '}
            No measurement ID is configured on this copy of the site, so the tag is not included. The public
            site uses measurement ID <code>{PUBLIC_GA_MEASUREMENT_ID}</code>.
          </>
        )}{' '}
        The tag is not loaded, and the analytics cookies below are not set, until you press Accept.
      </p>
      <h3>What Google Analytics collects after you accept</h3>
      <p>
        After you accept, Google receives a page view: the page address and title, the time, the referring
        page, a coarse location derived from your IP address, and technical details such as browser, device,
        language and screen size. A random client ID is stored in a cookie so a later visit from the same
        browser can be counted together. The site has no public accounts, so no account name is sent. Advertising
        identifiers are not sent.
      </p>
      <h3>Cookies set only after you accept</h3>
      <ul>
        {cookies.map((cookie) => (
          <li key={cookie.name}>
            <code>{cookie.name}</code> — {cookie.purpose} Kept for {cookie.lifetime}.
          </li>
        ))}
      </ul>
      <p>
        These are first-party cookies on this site&apos;s host. They are not set while you have not chosen, or
        while your choice is Reject. <code>_ga_*</code> names other than the one above are cleared as well if
        a previous visit left them behind.
      </p>
      <h3>Your choice</h3>
      <p>
        The choice is stored only in this browser, under the localStorage key <code>{CONSENT_STORAGE_KEY}</code>,
        with the value <code>granted</code> or <code>denied</code>. It stays until you change it or clear site
        data for this host. It is not sent to this site&apos;s server, and it is not a Google cookie.
      </p>
      <p>
        Before the Google tag is configured, the page sets Google consent mode v2 to denied for analytics
        storage, ad storage, ad user data and ad personalisation, and waits {WAIT_FOR_UPDATE_MS} milliseconds
        for a saved choice. A saved choice is applied again on the next page load, still before the tag is
        configured. Accept changes only analytics storage to granted. Ad storage, ad user data and ad
        personalisation stay denied, because this site does not run advertising.
      </p>
      <h3>How to withdraw</h3>
      <p>
        Use Cookie settings in the footer, then press Reject. That stores denied, tells Google consent mode
        to deny analytics storage again, and deletes the Google Analytics cookies on this browser. You can
        also clear site data in the browser. Reject, or never choosing, leaves the tag unloaded.
      </p>
      <h3>Google as processor, and IP addresses</h3>
      <p>
        Google provides Google Analytics and processes that data for the operator of this site. Google&apos;s
        Analytics terms describe Google as a processor of the data collected through the tag. Google says that
        Google Analytics 4 does not log or store individual IP addresses: it uses the address to derive a
        coarse location and then discards it, so the stored hit does not include the full IP. Google may
        process the data outside the United Kingdom under its own international transfer terms.
      </p>
      <p>
        Quizzes and games may still store a preference on your device, such as a sound switch. That stays on
        the device and is separate from Google Analytics.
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
