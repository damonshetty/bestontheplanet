import { getCategory } from '@/lib/data'
import { isNoindex, siteUrl } from '@/lib/site'

import { widgetData, type WidgetData } from './widget'

export const EMBED_SPORTS = ['snooker', 'darts', 'cricket', 'formula-1', 'chess'] as const

export async function loadWidget(slug: string): Promise<WidgetData | null> {
  if (!(EMBED_SPORTS as readonly string[]).includes(slug)) return null
  const loaded = await getCategory(slug)
  if (!loaded) return null
  return widgetData({
    sport: loaded.category.name,
    slug,
    asOf: loaded.snapshot?.asOf ?? null,
    baseUrl: siteUrl(),
    rows: loaded.snapshot?.ranked ?? [],
    private: isNoindex(),
  })
}
