import type { MetadataRoute } from 'next'

import { db, getHome, getMethods } from '@/lib/data'
import { absoluteUrl, isNoindex } from '@/lib/site'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (isNoindex()) return []
  const { rankings, hubs } = await getHome()
  const methods = await getMethods()
  const payload = await db()
  const people = await payload.find({
    collection: 'people',
    limit: 500,
    depth: 1,
    overrideAccess: true,
    pagination: false,
  })
  const now = new Date()
  const pages: MetadataRoute.Sitemap = [
    { url: absoluteUrl('/'), lastModified: now },
    { url: absoluteUrl('/methodology'), lastModified: now },
    { url: absoluteUrl('/methodology/forecasting'), lastModified: now },
    { url: absoluteUrl('/predictions'), lastModified: now },
    { url: absoluteUrl('/about'), lastModified: now },
    { url: absoluteUrl('/quizzes'), lastModified: now },
    { url: absoluteUrl('/quizzes/easy'), lastModified: now },
    { url: absoluteUrl('/quizzes/medium'), lastModified: now },
    { url: absoluteUrl('/quizzes/hard'), lastModified: now },
    { url: absoluteUrl('/games'), lastModified: now },
    { url: absoluteUrl('/games/higher-or-lower'), lastModified: now },
    { url: absoluteUrl('/games/order-five'), lastModified: now },
    { url: absoluteUrl('/games/whos-number-one'), lastModified: now },
    { url: absoluteUrl('/games/picks'), lastModified: now },
  ]
  for (const hub of hubs) pages.push({ url: absoluteUrl(`/${hub.slug}`), lastModified: now })
  for (const ranking of rankings) pages.push({ url: absoluteUrl(`/${ranking.slug}`), lastModified: now })
  for (const method of methods) pages.push({ url: absoluteUrl(`/methodology/${method.slug}`), lastModified: now })
  for (const person of people.docs) {
    const category = Array.isArray(person.categories) ? person.categories[0] : null
    if (category && typeof category === 'object') {
      pages.push({ url: absoluteUrl(`/${category.slug}/${person.slug}`), lastModified: now })
    }
  }
  return pages
}
