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

/** Hosts that are never an official ranking or results source. */
const NOT_OFFICIAL = /(^|\.)(wikipedia\.org|reddit\.com|facebook\.com|x\.com|twitter\.com|instagram\.com|tiktok\.com|youtube\.com|medium\.com|substack\.com)$/i

export function officialSourceProblem(url: string): string | null {
  if (!isHttpsUrl(url)) return 'must be a full https:// link'
  const host = new URL(url).hostname
  if (NOT_OFFICIAL.test(host)) return `${host} is not an official source; link the governing body, tour or league`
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
    officialSources: input.officialSources,
    exampleConfig: input.exampleConfig,
    status: 'queued' as const,
    contributorName: input.contributorName,
    contributorKey: key,
    adultConfirmed: true,
    ipHash,
  }
}
