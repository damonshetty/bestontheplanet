import type { MetadataRoute } from 'next'

import { getHome, getMethods, db } from '@/lib/data'
import { collectSitemapPaths } from '@/lib/indexing'
import { absoluteUrl } from '@/lib/site'

export const dynamic = 'force-dynamic'

/**
 * Lists the public pages. While the site is noindex the list is still
 * written, so the file is never empty, but robots.txt disallows crawling and
 * does not advertise it, and every page keeps noindex.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ rankings, hubs }, methods, payload] = await Promise.all([getHome(), getMethods(), db()])
  const now = new Date()
  const paths = await collectSitemapPaths(payload, { rankings, hubs }, methods)
  return paths.map((path) => ({ url: absoluteUrl(path), lastModified: now }))
}
