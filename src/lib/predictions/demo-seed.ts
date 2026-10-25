import type { Payload } from 'payload'

import { matches, races } from '../../seed/catalogue'
import { slugify } from '../text'
import { ensureChampionModels, evaluateResolvedFixtures, materialiseForecasts, retuneChampions } from './persist'

type Side = 'a' | 'b'

type DemoFixture = {
  slug: string
  name: string
  category: string
  startsOn: string
  shape: 'head-to-head' | 'field'
  eventSlug?: string
  entrants: { person: string; side?: Side }[]
  distance?: number
  scoreUnit?: string
  cricketFormat?: 'test' | 'odi' | 't20'
  cricketRole?: 'batting' | 'bowling' | 'keeping' | 'all-round'
  timeControl?: 'classical' | 'rapid' | 'blitz' | 'bullet'
}

const upcoming: DemoFixture[] = [
  {
    slug: 'demo-fx-snooker-ranking-five',
    name: 'Demo Ranking Five (fictional fixture)',
    category: 'snooker',
    startsOn: '2026-11-02',
    shape: 'head-to-head',
    entrants: [
      { person: 'BOTP-DEMO-SNK-A', side: 'a' },
      { person: 'BOTP-DEMO-SNK-B', side: 'b' },
    ],
    distance: 10,
    scoreUnit: 'frames',
  },
  {
    slug: 'demo-fx-darts-finals-two',
    name: 'Demo Finals Two (fictional fixture)',
    category: 'darts',
    startsOn: '2026-11-06',
    shape: 'head-to-head',
    entrants: [
      { person: 'BOTP-DEMO-DRT-A', side: 'a' },
      { person: 'BOTP-DEMO-DRT-C', side: 'b' },
    ],
    distance: 6,
    scoreUnit: 'legs',
  },
  {
    slug: 'demo-fx-cricket-test-five',
    name: 'Demo Test Five (fictional fixture)',
    category: 'cricket',
    startsOn: '2026-11-09',
    shape: 'field',
    entrants: [
      { person: 'BOTP-DEMO-CRI-A' },
      { person: 'BOTP-DEMO-CRI-B' },
      { person: 'BOTP-DEMO-CRI-C' },
    ],
    scoreUnit: 'contribution',
    cricketFormat: 'test',
    cricketRole: 'batting',
  },
  {
    slug: 'demo-fx-formula-1-grand-prix-four',
    name: 'Demo Grand Prix Four (fictional fixture)',
    category: 'formula-1',
    startsOn: '2026-11-08',
    shape: 'field',
    entrants: [
      { person: 'BOTP-DEMO-F1-A' },
      { person: 'BOTP-DEMO-F1-B' },
      { person: 'BOTP-DEMO-F1-C' },
      { person: 'BOTP-DEMO-F1-D' },
    ],
    scoreUnit: 'finishing-order',
  },
  {
    slug: 'demo-fx-chess-classical',
    name: 'Demo Classical (fictional fixture)',
    category: 'chess',
    startsOn: '2026-11-05',
    shape: 'head-to-head',
    entrants: [
      { person: 'BOTP-DEMO-CHS-A', side: 'a' },
      { person: 'BOTP-DEMO-CHS-B', side: 'b' },
    ],
    scoreUnit: 'game',
    timeControl: 'classical',
  },
]

function pastFixtures(): DemoFixture[] {
  const rows: DemoFixture[] = []
  for (const match of matches) {
    if (match.status === 'pending' || match.status === 'rejected') continue
    const eventSlug = slugify(`${match.category} ${match.name} ${match.date}`)
    rows.push({
      slug: `demo-fx-${eventSlug}`,
      name: `${match.name} (fictional replay)`,
      category: match.category,
      startsOn: match.date,
      shape: 'head-to-head',
      eventSlug,
      entrants: [
        { person: match.winner, side: 'a' },
        { person: match.loser, side: 'b' },
      ],
      distance: match.category === 'snooker' ? 10 : match.category === 'darts' ? 6 : undefined,
      scoreUnit: match.category === 'snooker' ? 'frames' : match.category === 'darts' ? 'legs' : 'game',
      timeControl: match.timeControl,
    })
  }
  for (const race of races) {
    const eventSlug = slugify(`${race.category} ${race.name} ${race.date}`)
    rows.push({
      slug: `demo-fx-${eventSlug}`,
      name: `${race.name} (fictional replay)`,
      category: race.category,
      startsOn: race.date,
      shape: 'field',
      eventSlug,
      entrants: race.finishers.map((finisher) => ({ person: finisher.person })),
      scoreUnit: race.category === 'cricket' ? 'contribution' : 'finishing-order',
      cricketFormat: race.cricketFormat,
      cricketRole: race.cricketRole,
    })
  }
  return rows
}

async function idBy(payload: Payload, collection: 'people' | 'events' | 'categories', field: 'personCode' | 'slug', value: string): Promise<number | null> {
  const found = await payload.find({
    collection,
    where: { [field]: { equals: value } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return found.docs[0]?.id ?? null
}

/** Idempotent fictional fixtures, locked forecasts, evaluations and one retune pass. */
export async function ensureDemoForecasts(payload: Payload): Promise<void> {
  const plan = [...pastFixtures(), ...upcoming]
  let fixtures = 0
  for (const fixture of plan) {
    const existing = await payload.find({
      collection: 'fixtures',
      where: { slug: { equals: fixture.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    if (existing.totalDocs > 0) continue
    const category = await idBy(payload, 'categories', 'slug', fixture.category)
    if (category == null) throw new Error(`No category ${fixture.category} for fixture ${fixture.slug}.`)
    const event = fixture.eventSlug ? await idBy(payload, 'events', 'slug', fixture.eventSlug) : null
    const entrants = []
    for (const entrant of fixture.entrants) {
      const person = await idBy(payload, 'people', 'personCode', entrant.person)
      if (person == null) throw new Error(`No person ${entrant.person} for fixture ${fixture.slug}.`)
      entrants.push({ person, side: entrant.side })
    }
    await payload.create({
      collection: 'fixtures',
      overrideAccess: true,
      data: {
        name: fixture.name,
        slug: fixture.slug,
        category,
        event: event ?? undefined,
        startsOn: fixture.startsOn,
        shape: fixture.shape,
        status: 'scheduled',
        entrants,
        distance: fixture.distance,
        scoreUnit: fixture.scoreUnit,
        cricketFormat: fixture.cricketFormat,
        cricketRole: fixture.cricketRole,
        timeControl: fixture.timeControl,
        isDemo: true,
        notes: 'Fictional demonstration fixture. Not a real event and not a real result.',
      },
    })
    fixtures += 1
  }
  const models = await ensureChampionModels(payload)
  const first = await materialiseForecasts(payload)
  const evaluated = await evaluateResolvedFixtures(payload)
  const tuned = await retuneChampions(payload)
  const second = await materialiseForecasts(payload)
  const evaluatedAgain = await evaluateResolvedFixtures(payload)
  console.log(
    `Forecast demo: ${fixtures} new fixtures, ${models} new models, ${first.created + second.created} predictions, ${evaluated + evaluatedAgain} evaluations.`,
  )
  for (const row of tuned) console.log(row.summary)
}
