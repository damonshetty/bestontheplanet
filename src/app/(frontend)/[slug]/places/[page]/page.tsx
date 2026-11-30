import { notFound, redirect } from 'next/navigation'

import { parseRankPage } from '@/lib/rank-pages'

import { SportRanking, sportMetadata } from '../../sport-ranking'

type Args = { params: Promise<{ slug: string; page: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug, page } = await params
  const rankedPage = parseRankPage(page)
  if (rankedPage == null || rankedPage < 2) return {}
  return sportMetadata(slug, rankedPage)
}

export default async function RankPlacesPage({ params }: Args) {
  const { slug, page } = await params
  const rankedPage = parseRankPage(page)
  if (rankedPage == null) notFound()
  if (rankedPage === 1) redirect(`/${slug}`)
  return SportRanking({ slug, rankedPage })
}
