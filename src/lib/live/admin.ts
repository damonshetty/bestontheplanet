import { assertCollectionAllowed } from '../../importers/policy'
import { cricketTier } from '../backtests/cricket-home'
import type { ChessTimeControl, CricketFormat } from '../scoring/types'
import type { LiveFixture } from './types'

export type AdminFixtureFile = {
  schema: 'live-admin-fixtures/1'
  credit: string
  fixtures: AdminFixture[]
}

export type AdminFixture = {
  id: string
  sport: 'cricket' | 'chess'
  name: string
  eventName: string
  startsAt: string
  entrants: { personId: string; side: 'a' | 'b' }[]
  cricketFormat?: CricketFormat
  timeControl?: ChessTimeControl
  homeId?: string | null
  eventTier?: number
  sourceUrl: string
  checkedOn: string
  credit: string
  venue?: string | null
  city?: string | null
  externalId?: string | null
}

const FORMATS = new Set(['test', 'odi', 't20'])
const CONTROLS = new Set(['classical', 'rapid', 'blitz', 'bullet'])

export function adminFixturesToLive(file: AdminFixtureFile): LiveFixture[] {
  if (file.schema !== 'live-admin-fixtures/1') throw new Error(`Unknown admin fixture schema "${file.schema}".`)
  const ids = new Set<string>()
  return file.fixtures.map((fixture) => {
    if (ids.has(fixture.id)) throw new Error(`Duplicate admin fixture id ${fixture.id}.`)
    ids.add(fixture.id)
    return one(fixture)
  })
}

function one(fixture: AdminFixture): LiveFixture {
  if (fixture.sport !== 'cricket' && fixture.sport !== 'chess') throw new Error(`Fixture ${fixture.id} has an unknown sport.`)
  if (!/^\d{4}-\d{2}-\d{2}T/.test(fixture.startsAt) || Number.isNaN(Date.parse(fixture.startsAt))) {
    throw new Error(`Fixture ${fixture.id} needs an ISO start time.`)
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fixture.checkedOn)) throw new Error(`Fixture ${fixture.id} needs a checked-on date.`)
  assertCollectionAllowed(fixture.sourceUrl)
  if (fixture.entrants.length !== 2) throw new Error(`Fixture ${fixture.id} needs two entrants.`)
  const sides = new Set(fixture.entrants.map((entrant) => entrant.side))
  if (!sides.has('a') || !sides.has('b')) throw new Error(`Fixture ${fixture.id} needs side a and side b.`)
  if (fixture.sport === 'cricket' && !FORMATS.has(fixture.cricketFormat ?? '')) {
    throw new Error(`Fixture ${fixture.id} needs a cricket format.`)
  }
  if (fixture.timeControl && !CONTROLS.has(fixture.timeControl)) throw new Error(`Fixture ${fixture.id} has a bad time control.`)
  const teams = fixture.entrants.map((entrant) => entrant.personId)
  const homeId = fixture.homeId ?? null
  if (homeId && !teams.includes(homeId)) throw new Error(`Fixture ${fixture.id} names a home side that is not playing.`)
  return {
    id: fixture.id,
    sport: fixture.sport,
    name: fixture.name,
    eventName: fixture.eventName,
    startsAt: fixture.startsAt,
    status: 'scheduled',
    entrants: fixture.entrants.map((entrant) => ({ personId: entrant.personId, side: entrant.side })),
    cricketFormat: fixture.cricketFormat,
    timeControl: fixture.timeControl,
    eventTier: fixture.eventTier ?? (fixture.sport === 'cricket' ? cricketTier(fixture.eventName, teams) : 4),
    homeId,
    sourceUrl: fixture.sourceUrl,
    checkedOn: fixture.checkedOn,
    credit: fixture.credit,
    enteredBy: 'admin',
    venue: fixture.venue ?? null,
    city: fixture.city ?? null,
    externalId: fixture.externalId ?? null,
    resultId: null,
    lockMissed: false,
  }
}
