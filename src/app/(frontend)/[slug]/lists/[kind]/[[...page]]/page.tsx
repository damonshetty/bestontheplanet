import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'

import { JsonLd } from '@/components/json-ld'
import { PlainList } from '@/components/ranking-list'
import { RankPager } from '@/components/rank-pager'
import { DraftFlag } from '@/components/shell'
import { getCategory, type BoardRow } from '@/lib/data'
import { formatUkDate, formatUkDateTime } from '@/lib/format'
import { categoryPageIsIndexable } from '@/lib/indexing-pages'
import { parseRankPage, rankPageHref, rankWindow } from '@/lib/rank-pages'
import { pageMetadata } from '@/lib/seo'
import { absoluteUrl } from '@/lib/site'

type Args = { params: Promise<{ slug: string; kind: string; page?: string[] }> }

function listKind(raw: string): 'provisional' | 'inactive' | null {
  if (raw === 'provisional' || raw === 'inactive') return raw
  return null
}

function listPage(parts: string[] | undefined): number | null {
  if (!parts || parts.length === 0) return 1
  if (parts.length !== 1) return null
  return parseRankPage(parts[0])
}

const COPY = {
  provisional: {
    title: 'Provisional',
    intro: 'Fewer verified results than the draft minimum, or not enough recent activity. Shown without a rank.',
  },
  inactive: {
    title: 'Inactive',
    intro: 'Not ranked. The site does not guess why someone is absent.',
  },
} as const

export async function generateMetadata({ params }: Args) {
  const { slug, kind: kindRaw, page: pageParts } = await params
  const kind = listKind(kindRaw)
  const page = listPage(pageParts)
  if (!kind || page == null || page < 1) return {}
  const loaded = await getCategory(slug)
  if (!loaded?.snapshot) return {}
  const rows = kind === 'provisional' ? loaded.snapshot.provisional : loaded.snapshot.inactive
  const window = rankWindow(rows.length, page)
  if (!window) return {}
  const indexable = await categoryPageIsIndexable({
    kind: loaded.category.kind,
    id: loaded.category.id,
    snapshot: loaded.snapshot,
    children: loaded.category.children,
  })
  const name = COPY[kind].title
  return pageMetadata({
    title: `${name} ${loaded.category.name} players`,
    description: `${name} players in the ${loaded.category.name} ranking, rows ${window.fromPlace} to ${window.toPlace} of ${window.total}.`,
    path: rankPageHref(slug, kind, page),
    indexable,
  })
}

export default async function SideListPage({ params }: Args) {
  const { slug, kind: kindRaw, page: pageParts } = await params
  const kind = listKind(kindRaw)
  const page = listPage(pageParts)
  if (!kind || page == null) notFound()
  if (pageParts && pageParts.length === 1 && page === 1) redirect(rankPageHref(slug, kind, 1))
  const loaded = await getCategory(slug)
  if (!loaded?.snapshot || loaded.category.kind !== 'ranking') notFound()
  const rows = rowsFor(kind, loaded.snapshot.provisional, loaded.snapshot.inactive)
  const window = rankWindow(rows.length, page)
  if (!window || rows.length === 0) notFound()
  const slice = rows.slice(window.start, window.end)
  const copy = COPY[kind]
  const crumbs = [
    { name: 'Home', path: '/' },
    { name: loaded.category.name, path: `/${loaded.category.slug}` },
    { name: copy.title, path: rankPageHref(loaded.category.slug, kind, page) },
  ]
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  }
  return (
    <>
      <JsonLd data={breadcrumb} />
      <nav className="crumbs" aria-label="Breadcrumb">
        {crumbs.map((crumb, index) => (
          <span key={crumb.path}>
            {index > 0 ? ' / ' : null}
            <Link href={crumb.path}>{crumb.name}</Link>
          </span>
        ))}
      </nav>
      <p className="kicker">Algorithm rank · unofficial</p>
      <h1 className="page-title">
        {copy.title} {loaded.category.name.toLowerCase()} players
      </h1>
      <DraftFlag status={loaded.category.status} />
      <p className="dek">
        {copy.intro}{' '}
        <Link href={`/${loaded.category.slug}`}>Back to the {loaded.category.name} ranking</Link>.
      </p>
      <p className="meta">
        {loaded.snapshot.computedAt
          ? `Last updated ${formatUkDateTime(loaded.snapshot.computedAt)}. Results through ${formatUkDate(loaded.snapshot.asOf)}.`
          : 'Not computed yet.'}
      </p>
      <RankPager slug={loaded.category.slug} kind={kind} window={window} />
      <PlainList rows={slice} category={loaded.category.slug} empty="" />
    </>
  )
}

function rowsFor(kind: 'provisional' | 'inactive', provisional: BoardRow[], inactive: BoardRow[]): BoardRow[] {
  return kind === 'provisional' ? provisional : inactive
}
