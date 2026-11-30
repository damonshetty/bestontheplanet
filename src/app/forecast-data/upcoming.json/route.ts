import { notFound } from 'next/navigation'

import { loadServiceSnapshot } from '@/lib/forecasts/service-snapshot'
import { forecastsPublic } from '@/lib/settings'

export const dynamic = 'force-dynamic'

/**
 * The forecast service's /forecasts/upcoming answer, baked from its public
 * snapshot so the static copy can answer "Try it live" with no server.
 */
export async function GET() {
  if (!forecastsPublic()) notFound()
  const snapshot = await loadServiceSnapshot()
  return Response.json(
    {
      generatedAt: snapshot.generatedAt,
      publication: snapshot.publication,
      disclaimer: snapshot.disclaimer,
      disclaimerUrl: snapshot.disclaimerUrl,
      forecasts: snapshot.upcoming,
    },
    { headers: { 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex, nofollow' } },
  )
}
