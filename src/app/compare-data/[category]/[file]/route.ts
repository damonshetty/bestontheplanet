import { loadComparePlayer } from '@/lib/compare/load'

export const dynamic = 'force-dynamic'

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

type Args = { params: Promise<{ category: string; file: string }> }

/**
 * One player's compare inputs, saved by the static export as
 * /compare-data/<sport>/<person>.json. The same public figures the person
 * page prints: rating history, place, score and the latest verified results.
 */
export async function GET(_request: Request, { params }: Args) {
  const { category, file } = await params
  const person = file.endsWith('.json') ? file.slice(0, -'.json'.length) : ''
  const headers = { 'X-Robots-Tag': 'noindex, nofollow' }
  if (!SLUG.test(category) || !SLUG.test(person)) return Response.json({ error: 'not found' }, { status: 404, headers })
  const data = await loadComparePlayer(category, person)
  if (!data) return Response.json({ error: 'not found' }, { status: 404, headers })
  return Response.json(data, { headers: { ...headers, 'Cache-Control': 'public, max-age=300' } })
}
