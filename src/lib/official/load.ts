import testData from '../../../data/official-ranks/test-data.json'

import { isValidOfficialList, type OfficialList } from './gap'

export const OFFICIAL_SPORTS = ['snooker', 'darts', 'cricket', 'formula-1', 'chess'] as const

export function officialList(slug: string): OfficialList | null {
  const value = (testData as Record<string, unknown>)[slug]
  return isValidOfficialList(value) ? value : null
}
