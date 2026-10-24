import type { MetadataRoute } from 'next'

import { absoluteUrl, isNoindex } from '@/lib/site'

export default function robots(): MetadataRoute.Robots {
  if (isNoindex()) {
    return { rules: { userAgent: '*', disallow: '/' } }
  }
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: absoluteUrl('/sitemap.xml'),
  }
}
