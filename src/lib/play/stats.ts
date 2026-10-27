import { addDays } from './clock'
import type { DevicePlay, GameId, GameStats } from './types'

const HISTORY_LIMIT = 30
const GAME_IDS: GameId[] = ['higher', 'order', 'clue']

export function emptyGameStats(): GameStats {
  return {
    lastPlayed: null,
    streak: 0,
    bestStreak: 0,
    played: 0,
    bestScore: null,
    lastScore: null,
    history: [],
  }
}

export function emptyDevice(): DevicePlay {
  return {
    version: 1,
    sound: false,
    games: {
      higher: emptyGameStats(),
      order: emptyGameStats(),
      clue: emptyGameStats(),
    },
    picks: {},
  }
}

function parseStats(value: unknown): GameStats {
  const empty = emptyGameStats()
  if (!value || typeof value !== 'object') return empty
  const record = value as Partial<GameStats>
  const history = Array.isArray(record.history)
    ? record.history.flatMap((entry) => {
        if (!entry || typeof entry !== 'object') return []
        const row = entry as { date?: unknown; score?: unknown; grid?: unknown }
        if (typeof row.date !== 'string' || typeof row.score !== 'number' || typeof row.grid !== 'string') return []
        return [{ date: row.date, score: row.score, grid: row.grid }]
      })
    : []
  return {
    lastPlayed: typeof record.lastPlayed === 'string' ? record.lastPlayed : null,
    streak: typeof record.streak === 'number' && record.streak > 0 ? Math.floor(record.streak) : 0,
    bestStreak: typeof record.bestStreak === 'number' && record.bestStreak > 0 ? Math.floor(record.bestStreak) : 0,
    played: typeof record.played === 'number' && record.played > 0 ? Math.floor(record.played) : 0,
    bestScore: typeof record.bestScore === 'number' ? record.bestScore : null,
    lastScore: typeof record.lastScore === 'number' ? record.lastScore : null,
    history: history.slice(-HISTORY_LIMIT),
  }
}

function parsePicks(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object') return {}
  const picks: Record<string, string> = {}
  for (const [key, pick] of Object.entries(value)) {
    if (typeof pick === 'string' && pick.trim() !== '') picks[key] = pick
  }
  return picks
}

/** Sound defaults off. A missing or broken save becomes an empty device record. */
export function parseDevice(value: unknown): DevicePlay {
  const empty = emptyDevice()
  if (!value || typeof value !== 'object') return empty
  const record = value as { sound?: unknown; games?: Partial<Record<GameId, unknown>>; picks?: unknown }
  const games = {} as Record<GameId, GameStats>
  for (const id of GAME_IDS) games[id] = parseStats(record.games?.[id])
  return {
    version: 1,
    sound: record.sound === true,
    games,
    picks: parsePicks(record.picks),
  }
}

export function recordResult(
  stats: GameStats,
  input: { date: string; score: number; grid: string; better: 'higher' | 'lower' },
): GameStats {
  if (stats.lastPlayed === input.date) return stats
  const continued = stats.lastPlayed != null && stats.lastPlayed === addDays(input.date, -1)
  const streak = continued ? stats.streak + 1 : 1
  const bestScore =
    stats.bestScore == null
      ? input.score
      : input.better === 'higher'
        ? Math.max(stats.bestScore, input.score)
        : Math.min(stats.bestScore, input.score)
  return {
    lastPlayed: input.date,
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    played: stats.played + 1,
    bestScore,
    lastScore: input.score,
    history: [...stats.history, { date: input.date, score: input.score, grid: input.grid }].slice(-HISTORY_LIMIT),
  }
}

export function resultForDate(stats: GameStats, date: string): { score: number; grid: string } | null {
  if (stats.lastPlayed !== date) return null
  const found = [...stats.history].reverse().find((entry) => entry.date === date)
  if (!found) return { score: stats.lastScore ?? 0, grid: '' }
  return { score: found.score, grid: found.grid }
}
