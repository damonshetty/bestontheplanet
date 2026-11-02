import { loadWidget } from '@/lib/embed/load'
import { EMBED_HEADERS, embedAllowed, NOINDEX_HEADER, widgetHtml } from '@/lib/embed/widget'

export const dynamic = 'force-dynamic'

/** The iframe widget. It is built from the same data as top10.json and sets no cookies. */
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!embedAllowed(process.env)) return new Response('Not found', { status: 404 })
  const data = await loadWidget(slug)
  if (!data) return new Response('Unknown sport', { status: 404 })
  return new Response(widgetHtml(data), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...EMBED_HEADERS, ...(process.env.SITE_NOINDEX !== 'false' ? NOINDEX_HEADER : {}) },
  })
}
