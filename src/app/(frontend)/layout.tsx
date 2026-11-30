import type { Metadata } from 'next'
import React from 'react'

import { AnalyticsPageViews, CookieBanner } from '@/components/cookie-banner'
import { JsonLd } from '@/components/json-ld'
import { SearchProvider } from '@/components/search-provider'
import { PreviewBanner, SiteFooter, SiteHeader } from '@/components/shell'
import { ViewTransitionNavigation } from '@/components/view-transition'
import { analyticsBootstrap, measurementId } from '@/lib/analytics/ga'
import { getCatalogue } from '@/lib/data'
import { moversAvailable } from '@/lib/movers/load'
import { condensed, sans, serif } from '@/lib/fonts'
import { robotsMetaContent, siteRobots } from '@/lib/seo'
import { absoluteUrl, organizationJsonLd, SITE_NAME, siteUrl } from '@/lib/site'

import './styles.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: 'Best on the planet right now',
  description: 'Live form rankings of who is best on the planet right now, scored from verified results.',
  robots: siteRobots(true),
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const [catalogue, showMovers] = await Promise.all([getCatalogue(), moversAvailable()])
  const organization = organizationJsonLd(absoluteUrl('/'))
  const robots = siteRobots(true)
  const gaId = measurementId()
  return (
    <html
      lang="en-GB"
      className={`${sans.variable} ${serif.variable} ${condensed.variable}`}
      suppressHydrationWarning
    >
      {robots.index && !gaId ? null : (
        <head>
          {gaId ? (
            <script id="botp-ga-consent" dangerouslySetInnerHTML={{ __html: analyticsBootstrap(gaId) }} />
          ) : null}
          {robots.index ? null : <meta name="robots" content={robotsMetaContent(robots)} />}
        </head>
      )}
      <body>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <SearchProvider catalogue={catalogue}>
          <PreviewBanner />
          {gaId ? <CookieBanner /> : null}
          <SiteHeader />
          <main id="content" className="shell">
            <ViewTransitionNavigation>{children}</ViewTransitionNavigation>
          </main>
          <SiteFooter showMovers={showMovers} />
          {gaId ? <AnalyticsPageViews /> : null}
        </SearchProvider>
        <JsonLd data={organization} />
      </body>
    </html>
  )
}
