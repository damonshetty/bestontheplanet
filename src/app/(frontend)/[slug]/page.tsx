import { SportRanking, sportMetadata } from './sport-ranking'

type Args = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Args) {
  const { slug } = await params
  return sportMetadata(slug, 1)
}

export default async function CategoryPage({ params }: Args) {
  const { slug } = await params
  return SportRanking({ slug, rankedPage: 1 })
}
