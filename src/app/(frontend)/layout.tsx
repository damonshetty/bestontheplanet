import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/fraunces/500.css'
import '@fontsource/fraunces/600-italic.css'
import '@fontsource/fraunces/600.css'
import '@fontsource/source-sans-3/400.css'
import '@fontsource/source-sans-3/600.css'
import type { Metadata } from 'next'
import React from 'react'

import { JsonLd } from '@/components/json-ld'
import { SearchProvider } from '@/components/search-provider'
import { PreviewBanner, SiteFooter, SiteHeader } from '@/components/shell'
import { ViewTransitionNavigation } from '@/components/view-transition'
import { getCatalogue } from '@/lib/data'
import { absoluteUrl, isNoindex, SITE_NAME, siteUrl } from '@/lib/site'

import './styles.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: 'Best on the planet right now',
  description: 'Live form rankings of who is best on the planet right now, scored from verified results.',
  robots: isNoindex() ? { index: false, follow: false } : { index: true, follow: true },
}

export default async function FrontendLayout({ children }: { children: React.ReactNode }) {
  const catalogue = await getCatalogue()
  const organization = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE_NAME,
    url: absoluteUrl('/'),
    description:
      'Independent live rankings of who is best on the planet right now. Not affiliated with any governing body.',
    founder: { '@type': 'Person', name: 'Damon S' },
  }
  return (
    <html lang="en-GB">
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
