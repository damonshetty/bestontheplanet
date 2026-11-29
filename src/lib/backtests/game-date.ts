export type GameDateMethod = 'broadcast-round-start' | 'pgn-utc-date' | 'pgn-date'

/**
 * A Lichess broadcast often writes the same [Date] and [UTCDate] on every round.
 * When that stamp is shared by rounds that start on different days, or it falls
 * outside the broadcast's own dates, the game date is the UTC date of the round's
 * startsAt. Otherwise the game keeps [UTCDate], then [Date].
 */
export function chooseGameDate(input: {
  dateTag: string | null
  utcDateTag: string | null
  roundStartsOn: string | null
  tagSharedByDifferentRoundStarts: boolean
  tagOutsideTour: boolean
}): { eventDate: string; method: GameDateMethod } {
  const tag = input.utcDateTag || input.dateTag
  const useRound =
    input.roundStartsOn != null && (input.tagSharedByDifferentRoundStarts || input.tagOutsideTour || tag == null)
  if (useRound && input.roundStartsOn) return { eventDate: input.roundStartsOn, method: 'broadcast-round-start' }
  if (input.utcDateTag) return { eventDate: input.utcDateTag, method: 'pgn-utc-date' }
  if (input.dateTag) return { eventDate: input.dateTag, method: 'pgn-date' }
  throw new Error('A game needs a PGN date or a broadcast round start.')
}
