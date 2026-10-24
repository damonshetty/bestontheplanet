export type PendingResultDraft = {
  personName: string
  opponentName?: string
  eventName: string
  eventDate: string
  eventTier: number
  position?: number
  score?: number
  outcome?: 'win' | 'loss' | 'draw'
  sourceUrl: string
  credit: string
  status: 'pending'
}

export type PersonLead = {
  name: string
  wikidataQid: string
  sourceUrl: string
  credit: string
}
