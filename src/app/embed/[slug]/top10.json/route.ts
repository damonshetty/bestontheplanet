import { loadWidget } from '@/lib/embed/load'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const data = await loadWidget(slug)
  if (!data) return Response.json({ error: 'Unknown sport' }, { status: 404 })
  return Response.json(data, {
    headers: { 'Cache-Control': 'public, max-age=900', 'Access-Control-Allow-Origin': '*' },
  })
}
