import type { Metadata } from 'next'
import React from 'react'

import { JsonLd } from '@/components/json-ld'
import { SearchProvider } from '@/components/search-provider'
import { PreviewBanner, SiteFooter, SiteHeader } from '@/components/shell'
import { ViewTransitionNavigation } from '@/components/view-transition'
import { getCatalogue } from '@/lib/data'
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
  const catalogue = await getCatalogue()
  const organization = organizationJsonLd(absoluteUrl('/'))
  const robots = siteRobots(true)
  return (
    <html lang="en-GB" className={`${sans.variable} ${serif.variable} ${condensed.variable}`}>
      {robots.index ? null : (
        <head>
          <meta name="robots" content={robotsMetaContent(robots)} />
        </head>
      )}
      <body>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <SearchProvider catalogue={catalogue}>
          <PreviewBanner />
          <SiteHeader />
          <main id="content" className="shell">
            <ViewTransitionNavigation>{children}</ViewTransitionNavigation>
          </main>
          <SiteFooter />
        </SearchProvider>
        <JsonLd data={organization} />
      </body>
    </html>
  )
}
