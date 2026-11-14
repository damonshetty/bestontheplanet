import type { MetadataRoute } from 'next'

import { getHome, getMethods, db } from '@/lib/data'
import { collectSitemapPaths } from '@/lib/indexing'
import { absoluteUrl, isNoindex } from '@/lib/site'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (isNoindex()) return []
  const [{ rankings, hubs }, methods, payload] = await Promise.all([getHome(), getMethods(), db()])
  const now = new Date()
  const paths = await collectSitemapPaths(payload, { rankings, hubs }, methods)
  return paths.map((path) => ({ url: absoluteUrl(path), lastModified: now }))
}
