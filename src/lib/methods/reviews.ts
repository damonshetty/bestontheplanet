import { ukDay } from '../format'

export type ConfigReview = {
  reviewerName: string
  role?: string | null
  reviewedOn?: string | null
  reviewedVersion: string
  note?: string | null
  creditPublicly?: boolean | null
}

export type ShownReview = { name: string; role: string | null; date: string | null; version: string; current: boolean; note: string | null }

/** Only reviewers who agreed to be named are shown. Newest first. A review of an older version is marked. */
export function shownReviews(reviews: ConfigReview[] | null | undefined, currentVersion: string): ShownReview[] {
  return (reviews ?? [])
    .filter((r) => r.creditPublicly === true && r.reviewerName?.trim())
    .map((r) => ({
      name: r.reviewerName.trim(),
      role: r.role?.trim() || null,
      date: ukDay(r.reviewedOn),
      version: r.reviewedVersion.trim(),
      current: r.reviewedVersion.trim() === currentVersion.trim(),
      note: r.note?.trim() || null,
    }))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
}
