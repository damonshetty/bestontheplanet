import { ukDay } from './format'

export const AGE_BANDS = [
  { id: 'u25', label: 'Under 25' },
  { id: '25-34', label: '25–34' },
  { id: '35-plus', label: '35 and over' },
] as const

export type AgeBandId = (typeof AGE_BANDS)[number]['id']

export function ageOn(bornOn: string | null | undefined, asOf: string): number | null {
  if (!bornOn) return null
  const born = ukDay(bornOn) ?? bornOn.slice(0, 10)
  const on = ukDay(asOf) ?? asOf.slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(born) || !/^\d{4}-\d{2}-\d{2}$/.test(on)) return null
  const [by, bm, bd] = born.split('-').map(Number)
  const [ay, am, ad] = on.split('-').map(Number)
  let age = ay - by
  if (am < bm || (am === bm && ad < bd)) age -= 1
  if (age < 0 || age > 120) return null
  return age
}

export function ageBand(age: number | null): AgeBandId | null {
  if (age == null) return null
  if (age < 25) return 'u25'
  if (age <= 34) return '25-34'
  return '35-plus'
}

export function ageBandLabel(age: number | null): string | null {
  const id = ageBand(age)
  return AGE_BANDS.find((band) => band.id === id)?.label ?? null
}
