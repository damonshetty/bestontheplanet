import { ageBand, type AgeBandId } from './age'

export const FORM_FILTERS = [
  { id: 'rising', label: 'Rising' },
  { id: 'falling', label: 'Falling' },
  { id: 'steady', label: 'No change' },
] as const

export type FormFilterId = (typeof FORM_FILTERS)[number]['id']

export type RankingFilters = {
  country: string
  ageBand: '' | AgeBandId
  form: '' | FormFilterId
}

type Filterable = {
  nationality: string | null
  age: number | null
  movementLabel: string
}

export function applyRankingFilters<T extends Filterable>(rows: T[], filters: RankingFilters): T[] {
  return rows.filter((row) => {
    if (filters.country && row.nationality !== filters.country) return false
    if (filters.ageBand && ageBand(row.age) !== filters.ageBand) return false
    if (filters.form === 'rising' && row.movementLabel !== 'up') return false
    if (filters.form === 'falling' && row.movementLabel !== 'down') return false
    if (filters.form === 'steady' && row.movementLabel !== 'unchanged') return false
    return true
  })
}
