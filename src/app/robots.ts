import type { MetadataRoute } from 'next'

import { forcesAllNoindex } from '@/lib/indexing-policy'
import { canonicalUrl } from '@/lib/site'

/**
 * Crawlers must be allowed to fetch noindex pages, or they never see the meta
 * tag. Do not Disallow those paths. The kill switch is the one case that
 * blocks the whole site, matching the old blanket noindex behaviour.
 */
export default function robots(): MetadataRoute.Robots {
  if (forcesAllNoindex()) {
    return { rules: { userAgent: '*', disallow: '/' } }
  }
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: canonicalUrl('/sitemap.xml'),
  }
}
