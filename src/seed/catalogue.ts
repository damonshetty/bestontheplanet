import type { ChessTimeControl, CricketFormat, CricketRole, PersonStatus } from '../lib/scoring/types'

export const DEMO_AS_OF = '2026-10-24'
export const EARLIER_AS_OF = '2026-09-01'

export type SeedPerson = {
  personCode: string
  name: string
  slug: string
  aliases: string[]
  status: PersonStatus
  category: string
  nationality: string
  bornOn: string
}

export type SeedMatch = {
  category: string
  date: string
  tier: number
  name: string
  winner: string
  loser: string
  status?: 'verified' | 'pending' | 'rejected'
  /** Both rows are draws. `winner` and `loser` are only the two names. */
  draw?: boolean
  /** Frame or leg difference. Omitted when the fictional card has no margin. */
  margin?: number
  timeControl?: ChessTimeControl
}

export type SeedRace = {
  category: string
  date: string
  tier: number
  name: string
  finishers: { person: string; position: number; score?: number }[]
  cricketFormat?: CricketFormat
  cricketRole?: CricketRole
}

export const hubs = [
  {
    slug: 'sports',
    name: 'Sports',
    summary: 'Live form rankings for sport. Each ranking is its own category and can be added without a code change.',
  },
  {
    slug: 'cue-sports',
    name: 'Cue sports',
    parent: 'sports',
    summary: 'Cue sports sit under Sports. Snooker is the launch ranking in this hub.',
  },
  {
    slug: 'motor-sports',
    name: 'Motor sports',
    parent: 'sports',
    summary: 'Motor sports sit under Sports. Formula 1 is the launch ranking in this hub.',
  },
  {
    slug: 'mind-sports',
    name: 'Mind sports',
    summary: 'Mind sports. Chess is the launch ranking.',
  },
]

function person(
  category: string,
  code: string,
  name: string,
  slug: string,
  nationality: string,
  bornOn: string,
  status: PersonStatus = 'active',
  aliases: string[] = [],
): SeedPerson {
  return { category, personCode: code, name, slug, status, aliases, nationality, bornOn }
}

export const people: SeedPerson[] = [
  person('snooker', 'BOTP-DEMO-SNK-A', 'Demo Player A', 'demo-player-a', 'England', '1998-04-12', 'active', [
    'Démo Player A',
    'The Baize',
  ]),
  person('snooker', 'BOTP-DEMO-SNK-B', 'Demo Player B', 'demo-player-b', 'Scotland', '2003-06-02', 'active', [
    'Pocket Ghost',
  ]),
  person('snooker', 'BOTP-DEMO-SNK-C', 'Demo Player C', 'demo-player-c', 'Wales', '1988-11-03'),
  person('snooker', 'BOTP-DEMO-SNK-D', 'Demo Player D', 'demo-player-d', 'Australia', '1994-01-19'),
  person('snooker', 'BOTP-DEMO-SNK-E', 'Demo Player E', 'demo-player-e', 'Netherlands', '1979-08-30', 'retired', [
    'Demo Player E (retired)',
  ]),
  person('snooker', 'BOTP-DEMO-SNK-F', 'Demo Player F', 'demo-player-f', 'India', '2001-02-14', 'inactive'),
  person('darts', 'BOTP-DEMO-DRT-A', 'Demo Arrow A', 'demo-arrow-a', 'England', '1991-03-03', 'active', [
    'Démo Arrow A',
    'Double Top',
  ]),
  person('darts', 'BOTP-DEMO-DRT-B', 'Demo Arrow B', 'demo-arrow-b', 'Netherlands', '2004-09-09'),
  person('darts', 'BOTP-DEMO-DRT-C', 'Demo Arrow C', 'demo-arrow-c', 'Scotland', '1986-12-01'),
  person('darts', 'BOTP-DEMO-DRT-D', 'Demo Arrow D', 'demo-arrow-d', 'Wales', '1996-07-20'),
  person('cricket', 'BOTP-DEMO-CRI-A', 'Demo Batter A', 'demo-batter-a', 'India', '1997-05-11', 'active', [
    'Démo Batter A',
    'Cover Drive',
  ]),
  person('cricket', 'BOTP-DEMO-CRI-B', 'Demo Batter B', 'demo-batter-b', 'Australia', '2002-11-21'),
  person('cricket', 'BOTP-DEMO-CRI-C', 'Demo Batter C', 'demo-batter-c', 'England', '1984-02-02'),
  person('cricket', 'BOTP-DEMO-CRI-D', 'Demo Batter D', 'demo-batter-d', 'Pakistan', '1999-09-09'),
  person('formula-1', 'BOTP-DEMO-F1-A', 'Demo Driver A', 'demo-driver-a', 'Spain', '2000-01-08', 'active', [
    'Démo Driver A',
    'Grid Ghost',
  ]),
  person('formula-1', 'BOTP-DEMO-F1-B', 'Demo Driver B', 'demo-driver-b', 'Brazil', '1993-04-04'),
  person('formula-1', 'BOTP-DEMO-F1-C', 'Demo Driver C', 'demo-driver-c', 'Japan', '2005-06-16'),
  person('formula-1', 'BOTP-DEMO-F1-D', 'Demo Driver D', 'demo-driver-d', 'Norway', '1982-10-10'),
  person('chess', 'BOTP-DEMO-CHS-A', 'Demo Chess Player A', 'demo-chess-player-a', 'Norway', '2001-12-01', 'active', [
    'Démo Chess Player A',
    'The Exchange',
  ]),
  person('chess', 'BOTP-DEMO-CHS-B', 'Demo Chess Player B', 'demo-chess-player-b', 'India', '1990-03-22'),
  person('chess', 'BOTP-DEMO-CHS-C', 'Demo Chess Player C', 'demo-chess-player-c', 'United States', '1995-08-08'),
  person('chess', 'BOTP-DEMO-CHS-D', 'Demo Chess Player D', 'demo-chess-player-d', 'France', '2006-01-02'),
  person('chess', 'BOTP-DEMO-CHS-E', 'Demo Chess Player E', 'demo-chess-player-e', 'Germany', '1987-07-07'),
]

const snooker: SeedMatch[] = [
  ['2025-11-20', 3, 'Demo Invitational', 'BOTP-DEMO-SNK-C', 'BOTP-DEMO-SNK-A'],
  ['2026-01-15', 4, 'Demo Ranking One', 'BOTP-DEMO-SNK-B', 'BOTP-DEMO-SNK-C'],
  ['2026-02-10', 3, 'Demo Invitational Two', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-C'],
  ['2026-03-05', 5, 'Demo Triple', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-B'],
  ['2026-04-18', 2, 'Demo Minor', 'BOTP-DEMO-SNK-C', 'BOTP-DEMO-SNK-B'],
  ['2026-05-22', 4, 'Demo Ranking Two', 'BOTP-DEMO-SNK-B', 'BOTP-DEMO-SNK-A'],
  ['2026-06-30', 3, 'Demo Summer', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-C'],
  ['2026-08-02', 5, 'Demo Crown', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-B'],
  ['2026-08-20', 4, 'Demo Ranking Three', 'BOTP-DEMO-SNK-B', 'BOTP-DEMO-SNK-C'],
  ['2026-09-12', 5, 'Demo Masters', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-C'],
  ['2026-09-20', 5, 'Demo Crown Two', 'BOTP-DEMO-SNK-C', 'BOTP-DEMO-SNK-B'],
  ['2026-09-28', 3, 'Demo Late', 'BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-D'],
  ['2026-10-10', 4, 'Demo Ranking Four', 'BOTP-DEMO-SNK-B', 'BOTP-DEMO-SNK-C'],
].map(([date, tier, name, winner, loser]) => ({
  category: 'snooker',
  date: String(date),
  tier: Number(tier),
  name: String(name),
  winner: String(winner),
  loser: String(loser),
  status: 'verified' as const,
}))

const snookerMargins: Record<string, number> = {
  'Demo Invitational': 2,
  'Demo Ranking One': 4,
  'Demo Invitational Two': 1,
  'Demo Triple': 7,
  'Demo Minor': 3,
  'Demo Ranking Two': 2,
  'Demo Summer': 5,
  'Demo Crown': 6,
  'Demo Ranking Three': 1,
  'Demo Masters': 4,
  'Demo Crown Two': 3,
  'Demo Late': 8,
  'Demo Ranking Four': 2,
}

const dartsMargins: Record<string, number> = {
  'Demo Open': 2,
  'Demo Major': 5,
  'Demo Players': 3,
  'Demo Euro': 1,
  'Demo Worlds': 6,
  'Demo Finals': 4,
}

function decorateMatch(match: SeedMatch): SeedMatch {
  if (match.category === 'snooker' && match.status !== 'pending' && match.status !== 'rejected') {
    return { ...match, margin: snookerMargins[match.name] ?? match.margin }
  }
  if (match.category === 'darts') return { ...match, margin: dartsMargins[match.name] ?? match.margin }
  if (match.category === 'chess' && !match.timeControl) {
    const timeControl: ChessTimeControl = match.name.includes('Rapid')
      ? 'rapid'
      : match.name.includes('Side')
        ? 'blitz'
        : 'classical'
    return { ...match, timeControl }
  }
  return match
}

export const matches: SeedMatch[] = [
  ...snooker,
  {
    category: 'snooker',
    date: '2026-10-18',
    tier: 5,
    name: 'Demo Unchecked',
    winner: 'BOTP-DEMO-SNK-C',
    loser: 'BOTP-DEMO-SNK-A',
    status: 'pending',
  },
  {
    category: 'snooker',
    date: '2026-07-07',
    tier: 4,
    name: 'Demo Rejected',
    winner: 'BOTP-DEMO-SNK-D',
    loser: 'BOTP-DEMO-SNK-A',
    status: 'rejected',
  },
  {
    category: 'snooker',
    date: '2026-06-01',
    tier: 4,
    name: 'Demo Retired Match',
    winner: 'BOTP-DEMO-SNK-E',
    loser: 'BOTP-DEMO-SNK-F',
    status: 'verified',
  },
  {
    category: 'snooker',
    date: '2026-08-01',
    tier: 3,
    name: 'Demo Retired Match Two',
    winner: 'BOTP-DEMO-SNK-E',
    loser: 'BOTP-DEMO-SNK-F',
    status: 'verified',
  },
  {
    category: 'snooker',
    date: '2026-09-15',
    tier: 5,
    name: 'Demo Inactive Match',
    winner: 'BOTP-DEMO-SNK-F',
    loser: 'BOTP-DEMO-SNK-E',
    status: 'verified',
  },
  ...[
    ['2026-02-02', 4, 'Demo Open', 'BOTP-DEMO-DRT-B', 'BOTP-DEMO-DRT-C'],
    ['2026-04-04', 5, 'Demo Major', 'BOTP-DEMO-DRT-A', 'BOTP-DEMO-DRT-B'],
    ['2026-06-06', 3, 'Demo Players', 'BOTP-DEMO-DRT-A', 'BOTP-DEMO-DRT-C'],
    ['2026-08-08', 4, 'Demo Euro', 'BOTP-DEMO-DRT-B', 'BOTP-DEMO-DRT-A'],
    ['2026-09-18', 5, 'Demo Worlds', 'BOTP-DEMO-DRT-A', 'BOTP-DEMO-DRT-C'],
    ['2026-10-02', 4, 'Demo Finals', 'BOTP-DEMO-DRT-A', 'BOTP-DEMO-DRT-D'],
  ].map(([date, tier, name, winner, loser]) => ({
    category: 'darts',
    date: String(date),
    tier: Number(tier),
    name: String(name),
    winner: String(winner),
    loser: String(loser),
    status: 'verified' as const,
  })),
  ...[
    ['2026-01-12', 4, 'Demo Classic A', 'BOTP-DEMO-CHS-A', 'BOTP-DEMO-CHS-B'],
    ['2026-02-20', 3, 'Demo Rapid', 'BOTP-DEMO-CHS-C', 'BOTP-DEMO-CHS-E'],
    ['2026-03-12', 5, 'Demo Candidates', 'BOTP-DEMO-CHS-A', 'BOTP-DEMO-CHS-C'],
    ['2026-05-12', 3, 'Demo Open', 'BOTP-DEMO-CHS-B', 'BOTP-DEMO-CHS-C'],
    ['2026-07-12', 4, 'Demo Elite', 'BOTP-DEMO-CHS-C', 'BOTP-DEMO-CHS-A'],
    ['2026-08-12', 4, 'Demo Elite Two', 'BOTP-DEMO-CHS-A', 'BOTP-DEMO-CHS-E'],
    ['2026-09-16', 5, 'Demo Title', 'BOTP-DEMO-CHS-B', 'BOTP-DEMO-CHS-A'],
    ['2026-10-06', 3, 'Demo Side Event', 'BOTP-DEMO-CHS-D', 'BOTP-DEMO-CHS-E'],
    ['2026-10-08', 4, 'Demo Elite Three', 'BOTP-DEMO-CHS-A', 'BOTP-DEMO-CHS-B'],
  ].map(([date, tier, name, winner, loser]) => ({
    category: 'chess',
    date: String(date),
    tier: Number(tier),
    name: String(name),
    winner: String(winner),
    loser: String(loser),
    status: 'verified' as const,
  })),
  {
    category: 'chess',
    date: '2026-04-02',
    tier: 4,
    name: 'Demo Draw',
    winner: 'BOTP-DEMO-CHS-C',
    loser: 'BOTP-DEMO-CHS-D',
    status: 'verified',
    draw: true,
    timeControl: 'classical',
  },
].map((match) => decorateMatch(match as SeedMatch))

export const races: SeedRace[] = [
  {
    category: 'formula-1',
    date: '2026-03-15',
    tier: 5,
    name: 'Demo Grand Prix',
    finishers: [
      { person: 'BOTP-DEMO-F1-A', position: 1 },
      { person: 'BOTP-DEMO-F1-B', position: 2 },
      { person: 'BOTP-DEMO-F1-C', position: 3 },
    ],
  },
  {
    category: 'formula-1',
    date: '2026-06-21',
    tier: 4,
    name: 'Demo Sprint',
    finishers: [
      { person: 'BOTP-DEMO-F1-B', position: 1 },
      { person: 'BOTP-DEMO-F1-A', position: 2 },
      { person: 'BOTP-DEMO-F1-C', position: 3 },
    ],
  },
  {
    category: 'formula-1',
    date: '2026-09-06',
    tier: 5,
    name: 'Demo Grand Prix Two',
    finishers: [
      { person: 'BOTP-DEMO-F1-A', position: 1 },
      { person: 'BOTP-DEMO-F1-C', position: 2 },
      { person: 'BOTP-DEMO-F1-B', position: 3 },
    ],
  },
  {
    category: 'formula-1',
    date: '2026-10-04',
    tier: 5,
    name: 'Demo Grand Prix Three',
    finishers: [
      { person: 'BOTP-DEMO-F1-A', position: 1 },
      { person: 'BOTP-DEMO-F1-B', position: 2 },
      { person: 'BOTP-DEMO-F1-C', position: 3 },
      { person: 'BOTP-DEMO-F1-D', position: 4 },
    ],
  },
  {
    category: 'cricket',
    date: '2026-05-02',
    tier: 3,
    name: 'Demo Match One',
    cricketFormat: 't20',
    cricketRole: 'batting',
    finishers: [
      { person: 'BOTP-DEMO-CRI-A', position: 1, score: 42 },
      { person: 'BOTP-DEMO-CRI-B', position: 2, score: 28 },
      { person: 'BOTP-DEMO-CRI-C', position: 3, score: 11 },
    ],
  },
  {
    category: 'cricket',
    date: '2026-08-01',
    tier: 4,
    name: 'Demo Match Two',
    cricketFormat: 'odi',
    cricketRole: 'batting',
    finishers: [
      { person: 'BOTP-DEMO-CRI-A', position: 1, score: 88 },
      { person: 'BOTP-DEMO-CRI-B', position: 2, score: 40 },
      { person: 'BOTP-DEMO-CRI-C', position: 3, score: 16 },
    ],
  },
  {
    category: 'cricket',
    date: '2026-09-10',
    tier: 5,
    name: 'Demo Match Three',
    cricketFormat: 'test',
    cricketRole: 'batting',
    finishers: [
      { person: 'BOTP-DEMO-CRI-B', position: 1, score: 91 },
      { person: 'BOTP-DEMO-CRI-A', position: 2, score: 54 },
      { person: 'BOTP-DEMO-CRI-C', position: 3, score: 22 },
    ],
  },
  {
    category: 'cricket',
    date: '2026-10-01',
    tier: 4,
    name: 'Demo Match Four',
    cricketFormat: 'test',
    cricketRole: 'bowling',
    finishers: [
      { person: 'BOTP-DEMO-CRI-A', position: 1, score: 70 },
      { person: 'BOTP-DEMO-CRI-B', position: 2, score: 35 },
      { person: 'BOTP-DEMO-CRI-D', position: 3, score: 9 },
    ],
  },
]

export const sources = [
  {
    name: 'Demonstration ledger',
    url: 'https://example.com/demo',
    licence: 'Fictional. Not a real source.',
    credit: 'Invented for the demonstration seed. example.com does not host these results.',
    role: 'demonstration' as const,
    termsCheckedOn: '2026-10-24',
    notes: 'Used only by fictional demo rows. Remove them with npm run clear-demo.',
  },
  {
    name: 'Cricsheet',
    url: 'https://cricsheet.org/',
    licence: 'Open Data Commons Attribution License (ODC-By)',
    credit: 'Cricsheet match data may be imported as a pending lead. Credit Cricsheet and ODC-By.',
    role: 'lead' as const,
    termsCheckedOn: '2026-10-24',
    notes: 'Not used for the seeded demonstration results. Import is off unless --enable is passed.',
  },
  {
    name: 'Lichess',
    url: 'https://lichess.org/api',
    licence: 'CC0',
    credit: 'Lichess public game data is CC0. Imported games stay pending until a second source is added.',
    role: 'lead' as const,
    termsCheckedOn: '2026-10-24',
    notes: 'Not a substitute for an official classical result.',
  },
  {
    name: 'Wikidata',
    url: 'https://www.wikidata.org/',
    licence: 'CC0',
    credit: 'Wikidata identifiers are CC0 and are only a lead until a primary source confirms the fact.',
    role: 'lead' as const,
    termsCheckedOn: '2026-10-24',
    notes: 'Do not copy Wikipedia text onto the site.',
  },
]
