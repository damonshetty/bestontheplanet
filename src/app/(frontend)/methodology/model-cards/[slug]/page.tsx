import { notFound } from 'next/navigation'

import { ModelCardArticle } from '@/components/governance'
import { modelCard, modelCardPath, modelCards } from '@/lib/governance/model-cards'
import { GOVERNANCE_INDEXABLE } from '@/lib/governance/responsible-ai'
import { pageMetadata } from '@/lib/seo'

type Args = { params: Promise<{ slug: string }> }

export function generateStaticParams() {
  return modelCards().map((card) => ({ slug: card.slug }))
}

export async function generateMetadata({ params }: Args) {
  const { slug } = await params
  const card = modelCard(slug)
  if (!card) return {}
  return pageMetadata({
    title: `${card.name} ${card.version}`,
    description: `Model card for ${card.name} ${card.version}: use, data, measured scores and limits.`,
    path: modelCardPath(slug),
    indexable: GOVERNANCE_INDEXABLE,
  })
}

export default async function ModelCardPage({ params }: Args) {
  const { slug } = await params
  const card = modelCard(slug)
  if (!card) notFound()
  return <ModelCardArticle card={card} />
}
