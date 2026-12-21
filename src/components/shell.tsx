import Link from 'next/link'

import { measurementId, trackingFooterLine } from '@/lib/analytics/ga'
import { forcesAllNoindex, pathIsIndexable } from '@/lib/indexing-policy'
import { operatorName } from '@/lib/operator'
import { forecastsPublic, publicWidgetEnabled } from '@/lib/settings'
import { isNoindex, showAdminLink, showMcpFooterLink, SITE_NAME } from '@/lib/site'

import { CookieSettingsLink } from './cookie-banner'
import { ForecastsNav } from './forecasts-nav'
import { NavFold } from './nav-fold'
import { SearchButton } from './search-button'

export function PreviewBanner({ path }: { path?: string }) {
  if (path && pathIsIndexable(path)) return null
  if (forcesAllNoindex() || !path) {
    if (!isNoindex()) return null
    return (
      <p className="preview">
        Private preview. Every page asks search engines not to index this site.
      </p>
    )
  }
  return <p className="preview">This page asks search engines not to index it.</p>
}

const NAV = [
  ['/', 'Rankings'],
  ['/predictions', 'Forecasts'],
  ['/methodology', 'Method'],
  ['/compare', 'Compare'],
  ['/quizzes', 'Quizzes'],
  ['/games', 'Games'],
  ['/about', 'About'],
] as const

/** Primary navigation. Forecasts shows only while the forecast pages are public. */
export function navItems(forecasts: boolean = forecastsPublic()) {
  return NAV.filter(([href]) => forecasts || href !== '/predictions')
}

function NavLinks({ layout }: { layout: 'bar' | 'fold' }) {
  return navItems().map(([href, label]) =>
    href === '/predictions' ? (
      <ForecastsNav key={href} layout={layout} />
    ) : (
      <Link key={href} href={href}>
        {label}
      </Link>
    ),
  )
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
          <NavLinks layout="bar" />
        </nav>
        <SearchButton />
        <NavFold>
          <nav aria-label="Primary">
            <NavLinks layout="fold" />
          </nav>
        </NavFold>
      </div>
    </header>
  )
}

export function SiteFooter({ showMovers = false }: { showMovers?: boolean }) {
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
        <Link href="/methodology/responsible-ai">Responsible AI</Link>
        <Link href="/methodology/model-cards">Model cards</Link>
        {forecastsPublic() ? (
          <>
            <Link href="/predictions">Forecasts and track record</Link>
            <Link href="/methodology/forecasting">How forecasts are made</Link>
            <Link href="/methodology/backtests">Forecast backtests</Link>
          </>
        ) : null}
        <Link href="/changelog">Changelog</Link>
        <Link href="/compare">Head to head</Link>
        <Link href="/form-vs-official">Form vs official</Link>
        {showMovers ? <Link href="/risers-and-fallers">Risers and fallers</Link> : null}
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
