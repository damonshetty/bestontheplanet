import { parseScoringConfig } from '../scoring/config'
import { isHttpsUrl } from './validate'

export type ProposalInput = {
  name: string
  parentHint: string
  whyRankable: string
  officialSources: string[]
  exampleConfig: Record<string, unknown>
  contributorName: string
  contributorEmail: string
  adultConfirmed: boolean
}
export type ProposalErrors = Partial<Record<keyof ProposalInput | 'form', string>>

const clean = (v: FormDataEntryValue | null | undefined, max: number) =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** Hosts that are never an official ranking or results source: encyclopaedias, wikis, social and blog platforms. */
const NOT_OFFICIAL = /(^|\.)(wikipedia\.org|wikimedia\.org|fandom\.com|reddit\.com|quora\.com|facebook\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|youtube\.com|medium\.com|substack\.com|blogspot\.com|wordpress\.com)$/i

/** Score and stats aggregators: they copy results from elsewhere, so link where they got them. */
const AGGREGATORS = /(^|\.)(flashscore\.[a-z.]+|sofascore\.com|livescore\.com|besoccer\.com|soccerway\.com|oddschecker\.com|oddsportal\.com|transfermarkt\.[a-z.]+|sportsreference\.com|statmuse\.com|espncricinfo\.com)$/i

/** List and SEO-farm sites: ranked opinion lists, not results. */
const LIST_SITES = /(^|\.)(ranker\.com|thetoptens\.com|listverse\.com|watchmojo\.com|sportskeeda\.com|essentiallysports\.com|thesportster\.com|therichest\.com|bleacherreport\.com|thetopfives\.com|topendsports\.com)$/i

/** A listicle path such as /top-10-best-players, on a host we do not already know to be official. */
const LISTICLE_PATH = /\/(top-?\d+|\d+-best|best-[a-z-]+-(of-all-time|ever))(\b|\/|-)/i

/**
 * Official bodies and record keepers we recognise: governing bodies, federations, tours and leagues,
 * Olympic bodies and record keepers. A host not on this list can still be used (for example the
 * subject's own site, or a federation we have not listed); a moderator checks it.
 */
const KNOWN_OFFICIAL = /(^|\.)(olympics\.com|paralympic\.org|worldathletics\.org|fifa\.com|uefa\.com|icc-cricket\.com|fide\.com|wst\.tv|pdc\.tv|wdf\.one|formula1\.com|fia\.com|worldsquash\.org|psasquashtour\.com|itftennis\.com|atptour\.com|wtatennis\.com|bwfbadminton\.com|ittf\.com|worldrugby\.org|worldaquatics\.com|uci\.org|guinnessworldrecords\.com|ratingsbase\.com)$/i
const OFFICIAL_SUFFIX = /\.(gov|gov\.uk|gouv\.fr|gc\.ca|gov\.au)$/i

export type SourceKind = 'known-official' | 'other-check'

/** How the moderator should treat a source that passed: known official body, or one to check (federation not yet listed, or the subject's own site). */
export function sourceKind(url: string): SourceKind {
  const host = new URL(url).hostname
  return KNOWN_OFFICIAL.test(host) || OFFICIAL_SUFFIX.test(host) ? 'known-official' : 'other-check'
}

export function officialSourceProblem(url: string): string | null {
  if (!isHttpsUrl(url)) return 'must be a full https:// link'
  const { hostname: host, pathname } = new URL(url)
  if (KNOWN_OFFICIAL.test(host) || OFFICIAL_SUFFIX.test(host)) return null
  if (NOT_OFFICIAL.test(host)) return `${host} is not an official source; link the governing body, federation, tour, league or record keeper`
  if (AGGREGATORS.test(host)) return `${host} collects results from elsewhere; link the official body that publishes them`
  if (LIST_SITES.test(host)) return `${host} publishes opinion lists, not results; link the official body that publishes them`
  if (LISTICLE_PATH.test(pathname)) return 'that looks like a "top N" list article, not an official results or rankings page'
  return null
}

export function parseProposal(form: FormData): { input?: ProposalInput; errors: ProposalErrors } {
  const sources = form.getAll('officialSource').map((s) => clean(s, 500)).filter(Boolean)
  const rawConfig = typeof form.get('exampleConfig') === 'string' ? String(form.get('exampleConfig')).slice(0, 20_000) : ''
  const errors: ProposalErrors = {}
  const name = clean(form.get('name'), 80)
  const whyRankable = clean(form.get('whyRankable'), 1000)
  if (name.length < 3) errors.name = 'Give the category name.'
  if (whyRankable.length < 40) errors.whyRankable = 'Say in a sentence or two how results are decided and published (40 characters or more).'
  if (sources.length < 1) errors.officialSources = 'At least one official source is required: the governing body, tour or league page that publishes results or rankings.'
  else {
    const bad = sources.map((s) => [s, officialSourceProblem(s)] as const).find(([, p]) => p)
    if (bad) errors.officialSources = `${bad[0]}: ${bad[1]}.`
    else if (new Set(sources.map((s) => s.toLowerCase())).size !== sources.length) errors.officialSources = 'Each source only once.'
  }
  let exampleConfig: Record<string, unknown> = {}
  try {
    const parsed = JSON.parse(rawConfig) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Example config must be a JSON object.')
    // A proposal is always a draft, whatever was typed.
    exampleConfig = { ...(parsed as Record<string, unknown>), status: 'draft' }
    parseScoringConfig(exampleConfig)
  } catch (error) {
    errors.exampleConfig = `Example config: ${error instanceof Error ? error.message.replace(/^Unexpected token.*/, 'not valid JSON.') : 'not valid.'}`
  }
  const contributorName = clean(form.get('contributorName'), 40)
  const contributorEmail = clean(form.get('contributorEmail'), 120).toLowerCase()
  if (contributorName.length < 2) errors.contributorName = 'Give a name to be credited by.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contributorEmail)) errors.contributorEmail = 'Give an email address. It is never shown.'
  const adultConfirmed = form.get('adultConfirmed') === 'yes'
  if (!adultConfirmed) errors.adultConfirmed = 'You must be 18 or over.'
  if (Object.keys(errors).length) return { errors }
  return {
    input: { name, parentHint: clean(form.get('parentHint'), 80), whyRankable, officialSources: sources, exampleConfig, contributorName, contributorEmail, adultConfirmed },
    errors,
  }
}

/** A minimal starting config shown on the form. Proposers edit it; it is always saved as a draft. */
export const EXAMPLE_CONFIG_TEMPLATE = {
  version: '0.1.0-draft',
  status: 'draft',
  windowMonths: 12,
  decayHalfLifeMonths: 6,
  minActivity: 3,
  minRecentActivity: 1,
  recentActivityMonths: 6,
  inactiveMonths: 12,
  minCoverage: 0.4,
  elo: { initial: 1500, kFactor: 24, scale: 400 },
  inputs: [{ key: 'recent', label: 'Recent results', block: 'recent_results', weight: 35 }],
  eventTiers: [{ tier: 5, label: 'Major' }],
  notes: ['Say which events count and why.'],
}

export function proposalRecord(input: ProposalInput, key: string, ipHash: string) {
  return {
    name: input.name,
    parentHint: input.parentHint || undefined,
    whyRankable: input.whyRankable,
    officialSources: input.officialSources.map((url) => ({ url, kind: sourceKind(url) })),
    exampleConfig: input.exampleConfig,
    status: 'queued' as const,
    contributorName: input.contributorName,
    contributorKey: key,
    adultConfirmed: true,
    ipHash,
  }
}
