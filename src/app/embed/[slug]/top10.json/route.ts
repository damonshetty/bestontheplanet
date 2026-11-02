import { publicWidgetEnabled } from '@/lib/settings'
import { loadWidget } from '@/lib/embed/load'
import { NOINDEX_HEADER } from '@/lib/embed/widget'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!publicWidgetEnabled()) return new Response('Not found', { status: 404 })
  const { slug } = await params
  const data = await loadWidget(slug)
  if (!data) return Response.json({ error: 'Unknown sport' }, { status: 404 })
  return Response.json(data, {
    headers: { 'Cache-Control': 'public, max-age=900', 'Access-Control-Allow-Origin': '*', ...(process.env.SITE_NOINDEX !== 'false' ? NOINDEX_HEADER : {}) },
  })
}
