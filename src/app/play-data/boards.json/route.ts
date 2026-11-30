import { loadPlayBoards } from '@/lib/play/boards'

export const dynamic = 'force-dynamic'

/**
 * The ranking boards the daily games are built from. The static export saves
 * this file so the browser can build a later day's puzzle with no server.
 * Names, places and ratings only, the same figures the public boards print.
 */
export async function GET() {
  const boards = await loadPlayBoards()
  return Response.json(
    { boards },
    { headers: { 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex, nofollow' } },
  )
}
