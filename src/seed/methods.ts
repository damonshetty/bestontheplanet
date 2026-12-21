import { draftElo } from '../lib/scoring/config'
import type { ScoringConfig, ScoringInput } from '../lib/scoring/types'

const tiers = [
  { tier: 5, label: 'Top tier (majors, world championships, Triple Crown, grands prix)' },
  { tier: 4, label: 'Ranking or elite event' },
  { tier: 3, label: 'Secondary event' },
  { tier: 2, label: 'Minor event' },
  { tier: 1, label: 'Other' },
]

export const uncertainty = {
  initialDeviation: 350,
  minDeviation: 40,
  maxDeviation: 350,
  volatility: 0.06,
  tau: 0.5,
  ratingPeriodDays: 7,
}

export const METHOD_VERSION = '0.2.0-draft'

/** Slug of a published methodology version, shared with the seed and the model cards. */
export function methodVersionSlug(sport: string, version = METHOD_VERSION): string {
  return `${sport}-form-v${version.replaceAll('.', '-')}`
}

const extensionNote =
  '0.2.0-draft keeps an Elo point rating so K stays a parameter, and adds a Glicko-2 rating deviation. The 95% band is the rating ± 1.96 deviations. Deviation starts at 350, falls when results arrive, and widens by one rating period every 7 days without a result, capped at 350. A wide deviation pulls a forecast toward even. It does not invent a result.'

function method(
  version: string,
  inputs: ScoringInput[],
  notes: string[],
  overrides: Partial<ScoringConfig> = {},
): ScoringConfig {
  return {
    version,
    status: 'draft',
    windowMonths: 12,
    decayHalfLifeMonths: 6,
    minActivity: 3,
    minRecentActivity: 1,
    recentActivityMonths: 6,
    inactiveMonths: 12,
    minCoverage: 0.4,
    elo: draftElo(),
    uncertainty,
    marginOfVictory: { enabled: false, alpha: 0, cap: 1 },
    forecast: { recentWeightFactor: 1 },
    inputs,
    eventTiers: tiers,
    notes: [extensionNote, ...notes],
    ...overrides,
  }
}

const draftNote =
  'DRAFT. These weights are not approved. They are copied from the project plan so the framework can be tried. They are not a published ranking.'

export const methods = {
  snooker: method(
    METHOD_VERSION,
    [
      { key: 'recent', label: 'Results in the window, weighted by event tier', block: 'recent_results', weight: 35 },
      { key: 'rating', label: 'Site rating from verified matches', block: 'live_rating', weight: 20 },
      { key: 'opposition', label: 'Wins weighted by opponent rating', block: 'strength_of_opposition', weight: 15 },
      { key: 'official', label: 'Current official ranking', block: 'official_ranking', weight: 10 },
      { key: 'centuries', label: 'Centuries and high breaks per frame', block: 'category_specific', weight: 10 },
      { key: 'consistency', label: 'Share of events reaching the last 16', block: 'consistency', weight: 10 },
    ],
    [
      draftNote,
      'The site rating starts at 1,500 at the opening of the window and moves only on verified results inside it.',
      'Centuries per frame and the official ranking are excluded until a verified figure is stored. Missing is never treated as zero.',
      'Men’s and women’s rankings are not split in this draft.',
      'Margin of victory uses the frame difference when both scores were published. A missing margin does not shrink the update. The cap is 1.5.',
    ],
    { adapter: { kind: 'snooker' }, marginOfVictory: { enabled: true, alpha: 0.12, cap: 1.5 } },
  ),
  darts: method(METHOD_VERSION, [
    { key: 'recent', label: 'Results in the window, weighted by event tier', block: 'recent_results', weight: 30 },
    { key: 'average', label: 'Three-dart average relative to the field', block: 'category_specific', weight: 20 },
    { key: 'rating', label: 'Site rating from verified matches', block: 'live_rating', weight: 20 },
    { key: 'opposition', label: 'Wins against strong opponents', block: 'strength_of_opposition', weight: 10 },
    { key: 'official', label: 'Official Order of Merit', block: 'official_ranking', weight: 10 },
    { key: 'consistency', label: 'Share of events reaching the last 16', block: 'consistency', weight: 10 },
  ], [
    draftNote,
    'Three-dart averages and the Order of Merit are excluded until a verified figure is stored.',
    'PDC and WDF pages are not scraped. Results are logged by hand with a source link.',
    'Margin of victory uses the leg difference when it was published. A missing margin is left out. The cap is 1.45.',
  ], { adapter: { kind: 'darts' }, marginOfVictory: { enabled: true, alpha: 0.1, cap: 1.45 } }),
  cricket: method(METHOD_VERSION, [
    { key: 'recent', label: 'Runs or wickets in the window, relative to peers', block: 'recent_results', weight: 35 },
    { key: 'opposition', label: 'Opponent strength and conditions', block: 'strength_of_opposition', weight: 20 },
    { key: 'official', label: 'Official ICC player rating', block: 'official_ranking', weight: 20 },
    { key: 'big', label: 'ICC events and deciding matches', block: 'big_event', weight: 15, minTier: 4 },
    { key: 'consistency', label: 'Spread of scores across innings', block: 'consistency', weight: 10 },
  ], [
    draftNote,
    'This draft is one combined list. Format and role change the size of the rating step. They do not open separate published tables. A longer Test window is not applied.',
    'Cricsheet may be imported only as a pending lead, with the ODC-By credit, and still needs a second source.',
    'Format weights, draft: Test 1, ODI 0.75, T20 0.55. Role weights, draft: batting 1, bowling 1, keeping 0.8, all-round 1. A blank format or role stays at 1.',
    'A cricket match updates ratings pairwise from the stored scores, with each pair divided by the number of opponents so one innings is not several matches. The score gap is the margin when both figures exist.',
  ], {
    adapter: {
      kind: 'cricket',
      formatWeights: { test: 1, odi: 0.75, t20: 0.55 },
      roleWeights: { batting: 1, bowling: 1, keeping: 0.8, 'all-round': 1 },
    },
    marginOfVictory: { enabled: true, alpha: 0.05, cap: 1.4 },
  }),
  'formula-1': method(METHOD_VERSION, [
    { key: 'opposition', label: 'Finish weighted by the strength of the field', block: 'strength_of_opposition', weight: 30 },
    { key: 'recent', label: 'Finishes in the window, weighted by event tier', block: 'recent_results', weight: 25 },
    { key: 'big', label: 'Wins and podiums at the top tier', block: 'big_event', weight: 20, minTier: 4 },
    { key: 'rating', label: 'Car-adjusted site rating (field model in this draft)', block: 'live_rating', weight: 15 },
    { key: 'consistency', label: 'Classified finishes as a share of starts', block: 'consistency', weight: 10 },
  ], [
    draftNote,
    'Team-mate comparison is not a separate table. Plackett-Luce scores the stored finishing order against the rest of the field.',
    'formula1.com is not scraped. Classifications are logged by hand from an allowed source, or from a licence if one is agreed.',
    'Finishing order updates the point rating with a Plackett-Luce gradient. Deviation still moves from one comparison with the rest of the field. There is no time-gap margin in this draft.',
  ], { adapter: { kind: 'formula-1', model: 'plackett-luce' } }),
  chess: method(
    METHOD_VERSION,
    [
      { key: 'official', label: 'Current official classical rating', block: 'official_ranking', weight: 30 },
      { key: 'recent', label: 'Results in elite events in the window', block: 'recent_results', weight: 25 },
      { key: 'big', label: 'Results in top-tier events', block: 'big_event', weight: 20, minTier: 4 },
      { key: 'opposition', label: 'Results against the strongest opponents', block: 'strength_of_opposition', weight: 15 },
      { key: 'consistency', label: 'Games played in the window', block: 'consistency', weight: 10 },
    ],
    [
      draftNote,
      'Open and women’s lists are not split in this draft.',
      'The official classical rating is the FIDE standard list for the month stored with the rating file. A player who is not on that list is left out of this input. Lichess and Wikidata are CC0 leads only.',
      'Time-control weights, draft: classical 1, rapid 0.55, blitz 0.3, bullet 0.15. A blank control stays at 1. Chess has no margin of victory.',
      'Forecasts use a Davidson draw term. Draft ν: classical 0.55, rapid 0.35, blitz 0.22, bullet 0.12. Snooker and darts do not use a draw.',
    ],
    {
      minActivity: 4,
      adapter: {
        kind: 'chess',
        timeControlWeights: { classical: 1, rapid: 0.55, blitz: 0.3, bullet: 0.15 },
        drawNu: { classical: 0.55, rapid: 0.35, blitz: 0.22, bullet: 0.12 },
      },
    },
  ),
} satisfies Record<string, ScoringConfig>

export const categoryCopy: Record<
  string,
  { name: string; summary: string; parent: string; objectivity: 'high' }
> = {
  snooker: {
    name: 'Snooker',
    parent: 'cue-sports',
    objectivity: 'high',
    summary:
      'Draft live form ranking for snooker. Demonstration names only. The method is Snooker Form 0.2.0-draft and is not approved.',
  },
  darts: {
    name: 'Darts',
    parent: 'sports',
    objectivity: 'high',
    summary:
      'Draft live form ranking for darts. Demonstration names only. PDC and WDF pages are not collected automatically.',
  },
  cricket: {
    name: 'Cricket',
    parent: 'sports',
    objectivity: 'high',
    summary:
      'Draft live form ranking for cricket. One combined demonstration list. Format and role change the rating step; they do not yet open separate tables.',
  },
  'formula-1': {
    name: 'Formula 1',
    parent: 'motor-sports',
    objectivity: 'high',
    summary:
      'Draft live form ranking for Formula 1 drivers. Demonstration names only. formula1.com is not scraped.',
  },
  chess: {
    name: 'Chess',
    parent: 'mind-sports',
    objectivity: 'high',
    summary:
      'Draft live form ranking for chess. Open and women’s lists are not split yet.',
  },
}
