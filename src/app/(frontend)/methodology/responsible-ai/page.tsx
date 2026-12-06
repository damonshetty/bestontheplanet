import { ResponsibleAiArticle } from '@/components/governance'
import { GOVERNANCE_INDEXABLE, RESPONSIBLE_AI_PATH } from '@/lib/governance/responsible-ai'
import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  title: 'Responsible AI',
  description: 'Guardrails, human oversight, model cards and the risk register for Best on the Planet.',
  path: RESPONSIBLE_AI_PATH,
  indexable: GOVERNANCE_INDEXABLE,
})

export default function ResponsibleAiPage() {
  return <ResponsibleAiArticle />
}
