import { ModelCardIndex } from '@/components/governance'
import { MODEL_CARDS_PATH, GOVERNANCE_INDEXABLE } from '@/lib/governance/responsible-ai'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Model cards',
  description: 'Intended use, data, licences, measured scores and limits for each live method.',
  path: MODEL_CARDS_PATH,
  indexable: GOVERNANCE_INDEXABLE,
})

export default function ModelCardsPage() {
  return <ModelCardIndex />
}
