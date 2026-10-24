import { draftElo } from '../lib/scoring/config'
import type { ScoringConfig, ScoringInput } from '../lib/scoring/types'

const tiers = [
  { tier: 5, label: 'Top tier (majors, world championships, Triple Crown, grands prix)' },
  { tier: 4, label: 'Ranking or elite event' },
  { tier: 3, label: 'Secondary event' },
  { tier: 2, label: 'Minor event' },
  { tier: 1, label: 'Other' },
]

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
    inputs,
    eventTiers: tiers,
    notes,
    ...overrides,
  }
}

const draftNote =
  'DRAFT. These weights are not approved. They are copied from the project plan so the framework can be tried. They are not a published ranking.'

export const methods = {
  snooker: method(
    '0.1.0-draft',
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
    ],
  ),
  darts: method('0.1.0-draft', [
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
  ]),
  cricket: method('0.1.0-draft', [
    { key: 'recent', label: 'Runs or wickets in the window, relative to peers', block: 'recent_results', weight: 35 },
    { key: 'opposition', label: 'Opponent strength and conditions', block: 'strength_of_opposition', weight: 20 },
    { key: 'official', label: 'Official ICC player rating', block: 'official_ranking', weight: 20 },
    { key: 'big', label: 'ICC events and deciding matches', block: 'big_event', weight: 15, minTier: 4 },
    { key: 'consistency', label: 'Spread of scores across innings', block: 'consistency', weight: 10 },
  ], [
    draftNote,
    'This draft is one combined list. Test, ODI and T20I, and batting, bowling and keeping, are not split yet. A Test window of 24 months is not applied.',
    'Cricsheet may be imported only as a pending lead, with the ODC-By credit, and still needs a second source.',
  ]),
  'formula-1': method('0.1.0-draft', [
    { key: 'opposition', label: 'Finish weighted by the strength of the field', block: 'strength_of_opposition', weight: 30 },
    { key: 'recent', label: 'Finishes in the window, weighted by event tier', block: 'recent_results', weight: 25 },
    { key: 'big', label: 'Wins and podiums at the top tier', block: 'big_event', weight: 20, minTier: 4 },
    { key: 'rating', label: 'Car-adjusted site rating (field model in this draft)', block: 'live_rating', weight: 15 },
    { key: 'consistency', label: 'Classified finishes as a share of starts', block: 'consistency', weight: 10 },
  ], [
    draftNote,
    'A separate team-mate comparison is not modelled yet. Field strength stands in for it and is marked as such.',
    'formula1.com is not scraped. Classifications are logged by hand from an allowed source, or from a licence if one is agreed.',
  ]),
  chess: method(
    '0.1.0-draft',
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
      'An official rating percentile is excluded until it is logged. Lichess and Wikidata are CC0 leads only.',
    ],
    { minActivity: 4 },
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
      'Draft live form ranking for snooker. Demonstration names only. The method is Snooker Form 0.1.0-draft and is not approved.',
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
      'Draft live form ranking for cricket. One combined demonstration list. Formats and roles are not split yet.',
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
      'Draft live form ranking for chess. Demonstration names only. Open and women’s lists are not split yet.',
  },
}
