import Link from 'next/link'

import { measurementId, trackingFooterLine } from '@/lib/analytics/ga'
import { operatorName } from '@/lib/operator'
import { publicWidgetEnabled } from '@/lib/settings'

import { isNoindex, showAdminLink, showMcpFooterLink, SITE_NAME } from '@/lib/site'

import { CookieSettingsLink } from './cookie-banner'
import { SearchButton } from './search-button'

export function PreviewBanner() {
  if (!isNoindex()) return null
  return (
    <p className="preview">
      Private preview. Every page asks search engines not to index this site.
    </p>
  )
}

const NAV = [
  ['/', 'Rankings'],
  ['/methodology', 'Method'],
  ['/compare', 'Compare'],
  ['/quizzes', 'Quizzes'],
  ['/games', 'Games'],
  ['/about', 'About'],
] as const

function NavLinks() {
  return NAV.map(([href, label]) => (
    <Link key={href} href={href}>
      {label}
    </Link>
  ))
}

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="wordmark">
          <span className="wordmark-live" aria-hidden="true" />
          <span className="wordmark-name">{SITE_NAME}</span>
        </Link>
        <nav className="nav-bar" aria-label="Primary">
          <NavLinks />
        </nav>
        <SearchButton />
        <details className="nav-fold">
          <summary>Menu</summary>
          <nav aria-label="Primary">
            <NavLinks />
          </nav>
        </details>
      </div>
    </header>
  )
}

export function SiteFooter() {
  const analytics = measurementId() !== null
  return (
    <footer className="site-footer">
      <p>
        bestontheplanet.org is independent and not affiliated with or endorsed by any governing body, tour, league,
        club, prize committee or person featured.
      </p>
      <p>
        {operatorName()
          ? `Operated by ${operatorName()} as a personal project in the United Kingdom.`
          : 'Operated as a personal project in the United Kingdom.'}{' '}
        {trackingFooterLine(analytics)}
      </p>
      <p className="footer-links">
        <Link href="/methodology">Methodology</Link>
        <Link href="/changelog">Changelog</Link>
        <Link href="/compare">Head to head</Link>
        <Link href="/form-vs-official">Form vs official</Link>
        <Link href="/risers-and-fallers">Risers and fallers</Link>
        {publicWidgetEnabled() ? <Link href="/widgets">Free widget</Link> : null}
        <Link href="/quizzes">Quizzes</Link>
        <Link href="/games">Daily games</Link>
        <Link href="/about">About and corrections</Link>
        <Link href="/architecture">Architecture</Link>
        <Link href="/scorecard">Eval scorecard</Link>
        {showMcpFooterLink() ? <Link href="/try-the-mcp">MCP simulation</Link> : null}
        <Link href="/privacy">Privacy</Link>
        {analytics ? <CookieSettingsLink /> : null}
        <Link href="/terms">Terms</Link>
        {showAdminLink() ? <Link href="/admin">Admin</Link> : null}
      </p>
    </footer>
  )
}

export function PeoplesRank({ subject }: { subject?: string }) {
  return (
    <aside className="peoples" aria-label="People's rank">
      <p className="kicker">Opinion · not live</p>
      <h2>People&apos;s rank</h2>
      <p>
        {subject ? `A vote on who is best at ${subject} right now` : 'A vote on who is best right now'} will sit in
        this panel. Voting is not switched on. When it is, it stays labelled as opinion and it never changes the
        algorithm rank.
      </p>
    </aside>
  )
}

export function DraftFlag({ status }: { status: string | null }) {
  if (status && status !== 'draft') return null
  return <p className="flag">Draft method. Not an approved ranking.</p>
}

export function DemoFlag({ on }: { on: boolean }) {
  if (!on) return null
  return (
    <p className="flag demo">
      Demonstration data. Every name here is fictional, for example Demo Player A. Nothing on this list is a real
      result.
    </p>
  )
}
