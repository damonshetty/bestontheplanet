import type { MetadataRoute } from 'next'

import { getHome, getMethods, db } from '@/lib/data'
import { collectSitemapPaths } from '@/lib/indexing'
import { forcesAllNoindex, pathIsAllowlisted } from '@/lib/indexing-policy'
import { absoluteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'

/**
 * Lists only URLs that may be indexed. The default allowlist is `/`,
 * `/methodology` and `/about` (a section also covers its children).
 * The kill switch writes an empty urlset. Content gates in collectSitemapPaths
 * still drop thin, demo and never-index routes inside an opened section.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (forcesAllNoindex()) return []
  const [{ rankings, hubs }, methods, payload] = await Promise.all([getHome(), getMethods(), db()])
  const now = new Date()
  const paths = (await collectSitemapPaths(payload, { rankings, hubs }, methods)).filter((path) => pathIsAllowlisted(path))
  return paths.map((path) => ({ url: absoluteUrl(path), lastModified: now }))
}
