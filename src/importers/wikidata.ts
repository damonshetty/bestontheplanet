import { WIKIDATA_CREDIT } from './policy'
import type { PersonLead } from './types'

/**
 * Reads a Wikidata SPARQL JSON result. A QID is an identifier lead.
 * It does not confirm a result, and it must not be copied in as a ranking.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function bindingValue(value: unknown): string | null {
  if (!isRecord(value) || typeof value.value !== 'string') return null
  return value.value
}

export function parseWikidataPeople(document: unknown): PersonLead[] {
  if (!isRecord(document) || !isRecord(document.results) || !Array.isArray(document.results.bindings)) {
    throw new Error('Wikidata response is missing results.bindings.')
  }
  const leads: PersonLead[] = []
  for (const binding of document.results.bindings) {
    if (!isRecord(binding)) continue
    const personUrl = bindingValue(binding.person) ?? bindingValue(binding.item)
    const name = bindingValue(binding.personLabel) ?? bindingValue(binding.itemLabel)
    if (!personUrl || !name) continue
    const qid = personUrl.match(/Q\d+$/)?.[0]
    if (!qid) continue
    leads.push({
      name,
      wikidataQid: qid,
      sourceUrl: personUrl,
      credit: WIKIDATA_CREDIT,
    })
  }
  return leads
}
