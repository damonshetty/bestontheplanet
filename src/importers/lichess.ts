import { LICHESS_CREDIT } from './policy'
import type { PendingResultDraft } from './types'
import { ukDay } from '../lib/format'

/**
 * Reads one Lichess game JSON object (CC0). Both players are drafted as pending.
 * A Lichess rating is not stored as an official ranking input.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function playerName(value: unknown): string | null {
  if (!isRecord(value)) return null
  const user = isRecord(value.user) ? value.user : null
  if (user && typeof user.name === 'string') return user.name
  if (typeof value.name === 'string') return value.name
  return null
}

export function parseLichessGame(document: unknown, sourceUrl: string): PendingResultDraft[] {
  if (!isRecord(document) || !isRecord(document.players)) {
    throw new Error('Lichess game is missing players.')
  }
  const white = playerName(document.players.white)
  const black = playerName(document.players.black)
  if (!white || !black) throw new Error('Lichess game is missing a player name.')

  let eventDate = ''
  if (typeof document.createdAt === 'number') {
    eventDate = ukDay(new Date(document.createdAt)) ?? ''
  } else if (typeof document.createdAt === 'string' && /^\d{4}-\d{2}-\d{2}/.test(document.createdAt)) {
    eventDate = ukDay(document.createdAt) ?? document.createdAt.slice(0, 10)
  }
  if (!eventDate) throw new Error('Lichess game is missing a date.')

  const id = typeof document.id === 'string' ? document.id : 'game'
  const winner = document.winner
  const outcomeFor = (colour: 'white' | 'black'): 'win' | 'loss' | 'draw' => {
    if (winner !== 'white' && winner !== 'black') return 'draw'
    return winner === colour ? 'win' : 'loss'
  }

  const sides: Array<['white' | 'black', string, string]> = [
    ['white', white, black],
    ['black', black, white],
  ]
  return sides.map(([colour, personName, opponentName]) => ({
    personName,
    opponentName,
    eventName: `Lichess ${id}`,
    eventDate,
    eventTier: 2,
    outcome: outcomeFor(colour),
    sourceUrl,
    credit: LICHESS_CREDIT,
    status: 'pending' as const,
  }))
}
