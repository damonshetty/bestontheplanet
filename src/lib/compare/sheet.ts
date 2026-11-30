import type { HistoryPoint, ResultView } from '../data'
import { findMeetings, type Meeting, type MeetingSide } from '../meetings'
import { colourFor } from './colours'
import { compareHref, compareOgPath, type CompareSelection, type PlayerRef } from './refs'
import { recordsGrid, type RecordCell, type ResultCard } from './records'
import { compareStatRows, type StatRow } from './stats'

/**
 * One player's compare inputs. The server builds it from the database; the
 * static export saves the same object as /compare-data/<sport>/<person>.json
 * so the browser can build the sheet with no server.
 */
export type ComparePlayerData = {
  name: string
  personCode: string
  categoryId: number
  categorySlug: string
  categoryName: string
  nationality: string | null
  ageLabel: string | null
  isDemo: boolean
  asOf: string | null
  rank: number | null
  score: number | null
  elo: number | null
  deviation: number | null
  ratingLow: number | null
  ratingHigh: number | null
  movement: number | null
  movementLabel: string | null
  resultsCounted: number | null
  history: HistoryPoint[]
  results: ResultView[]
}

export type LoadedPlayer = ComparePlayerData & {
  ref: PlayerRef
  stroke: string
  dash: string
}

export type CompareMeeting = Meeting & {
  leftName: string
  rightName: string
}

export type CompareSheetData = {
  selection: CompareSelection
  players: LoadedPlayer[]
  missing: string[]
  stats: StatRow[]
  records: RecordCell[]
  meetings: CompareMeeting[]
  sharePath: string
  ogPath: string
}

function resultCards(results: ResultView[]): ResultCard[] {
  return results.map((result) => ({
    eventName: result.eventName,
    eventDate: result.eventDate,
    outcome: result.outcome,
    position: result.position,
    opponent: result.opponent,
  }))
}

function meetingSides(results: ResultView[]): MeetingSide[] {
  return results.map((result) => ({
    eventName: result.eventName,
    eventDate: result.eventDate,
    outcome: result.outcome,
    position: result.position,
    score: result.score,
    opponent: result.opponent,
    sourceUrl: result.sourceUrl,
  }))
}

/** Pure: the same sheet from the same inputs, on the server or in the browser. */
export function assembleComparison(selection: CompareSelection, found: (ComparePlayerData | null)[]): CompareSheetData {
  const players: LoadedPlayer[] = []
  const missing: string[] = []
  selection.refs.forEach((ref, index) => {
    const data = found[index]
    if (!data) {
      missing.push(ref.key)
      return
    }
    const colour = colourFor(players.length)
    players.push({ ...data, ref, stroke: colour.stroke, dash: colour.dash })
  })
  const meetings: CompareMeeting[] = []
  for (let leftIndex = 0; leftIndex < players.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < players.length; rightIndex += 1) {
      const left = players[leftIndex]
      const right = players[rightIndex]
      const rows = findMeetings(left.name, right.name, meetingSides(left.results), meetingSides(right.results))
      for (const meeting of rows) meetings.push({ ...meeting, leftName: left.name, rightName: right.name })
    }
  }
  const refs = players.map((player) => player.ref)
  return {
    selection,
    players,
    missing,
    stats: compareStatRows(
      players.map((player) => ({
        key: player.ref.key,
        rank: player.rank,
        score: player.score,
        elo: player.elo,
        deviation: player.deviation,
        movement: player.movement,
        results: player.resultsCounted,
      })),
    ),
    records: recordsGrid(players.map((player) => ({ key: player.ref.key, name: player.name, results: resultCards(player.results) }))),
    meetings,
    sharePath: compareHref(refs),
    ogPath: compareOgPath(refs),
  }
}

/** Where the static copy keeps one player's compare inputs. */
export function compareDataPath(category: string, person: string): string {
  return `/compare-data/${category}/${person}.json`
}
