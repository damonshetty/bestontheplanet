import snapshot from './public-snapshot.json'

/**
 * Browser simulation of the public MCP tools over the saved demonstration
 * fixture. It does not call the MCP server, does not hold a key, and does not
 * run the ask model.
 */

export const PLAYGROUND_BANNER =
  'This is a browser simulation over a saved snapshot. It is not the live MCP server, and it holds no keys.'

export const COMING_SOON_URL = 'https://mcp.bestontheplanet.org/mcp'
export const LOCAL_MCP_URL = 'http://127.0.0.1:5090/mcp'
export const DISCLAIMER = 'For demonstration only, not betting advice. 18+ if you gamble'
export const DISCLAIMER_URL = 'https://www.begambleaware.org/'

export const CLAUDE_DESKTOP_CONFIG = `{
  "mcpServers": {
    "bestontheplanet": {
      "url": "${COMING_SOON_URL}"
    }
  }
}
`

export const VSCODE_MCP_CONFIG = `{
  "servers": {
    "bestontheplanet": {
      "type": "http",
      "url": "${LOCAL_MCP_URL}"
    }
  }
}
`

const ALWAYS_TOOLS = ['search', 'get_entry', 'compare', 'ask'] as const
const FORECAST_TOOLS = ['get_forecast', 'track_record'] as const

export type ToolName = (typeof ALWAYS_TOOLS)[number] | (typeof FORECAST_TOOLS)[number]

type PersonRow = {
  personCode: string
  name: string
  slug: string
  sport: string
  aliases: string[]
  nationality: string
  status: string
  officialRank: number | null
  isDemo: boolean
  list: 'ranked' | 'inactive' | 'provisional'
  rank: number | null
  officialBody: string
  asOf: string
  id: string
}

type ForecastRow = {
  id: string
  matchId: string
  sport: string
  status: string
  sideA: string
  sideB: string
  outcomes: { id: string; probability: number }[]
}

type TrackRow = ForecastRow & { correct?: boolean }

const categories = new Map(snapshot.categories.map((category) => [category.slug, category]))

function preparePeople(): PersonRow[] {
  const drafted = snapshot.people.map((person) => ({
    ...person,
    list: 'ranked' as PersonRow['list'],
    rank: null as number | null,
    officialBody: categories.get(person.sport)?.officialBody ?? '',
    asOf: categories.get(person.sport)?.asOf ?? '',
    id: `${person.sport}:${person.personCode}`,
  }))
  const sports = [...new Set(drafted.map((person) => person.sport))]
  for (const sport of sports) {
    const group = drafted.filter((person) => person.sport === sport)
    const ranked = group
      .filter((person) => person.status === 'active' && person.officialRank != null)
      .sort((a, b) => (a.officialRank ?? 0) - (b.officialRank ?? 0) || a.personCode.localeCompare(b.personCode))
    ranked.forEach((person, index) => {
      person.rank = index + 1
    })
    for (const person of group) {
      if (person.status === 'retired' || person.status === 'inactive') {
        person.list = 'inactive'
        person.rank = null
      } else if (person.officialRank == null) {
        person.list = 'provisional'
        person.rank = null
      } else {
        person.list = 'ranked'
      }
    }
  }
  return drafted
}

const people = preparePeople()
const upcoming = snapshot.upcoming as ForecastRow[]
const trackRecord = snapshot.trackRecord as TrackRow[]

export function toolsFor(forecastsOn: boolean): ToolName[] {
  return forecastsOn ? [...ALWAYS_TOOLS, ...FORECAST_TOOLS] : [...ALWAYS_TOOLS]
}

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
}

function compact(value: string): string {
  return fold(value).replace(/[^a-z0-9]/g, '')
}

function forbidden(query: string): boolean {
  return /[<>{}[\]\\;|$`]/.test(query) || [...query].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)
}

function score(person: PersonRow, query: string): number {
  if (!query.trim()) return 50
  const foldedQuery = fold(query)
  const compactQuery = compact(query)
  if (compactQuery.length >= 8 && compact(person.personCode) === compactQuery) return 100
  if (fold(person.name) === foldedQuery) return 100
  if (person.aliases.some((alias) => fold(alias) === foldedQuery)) return 100
  if (foldedQuery.length >= 4 && fold(person.name).includes(foldedQuery)) return 80
  if (person.aliases.some((alias) => foldedQuery.length >= 4 && fold(alias).includes(foldedQuery))) return 90
  if (fold(person.nationality) === foldedQuery) return 70
  return 0
}

function hit(person: PersonRow) {
  return {
    id: person.id,
    personCode: person.personCode,
    name: person.name,
    sport: person.sport,
    list: person.list,
    rank: person.rank,
    officialRank: person.officialRank,
    isDemo: true,
  }
}

function entry(person: PersonRow) {
  return {
    ...hit(person),
    slug: person.slug,
    status: person.status,
    nationality: person.nationality,
    officialBody: person.officialBody.trim() ? person.officialBody : null,
    asOf: person.asOf,
    sourceChunkId: `${person.id}:structured`,
  }
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed || trimmed.length > max) return null
  return trimmed
}

function forecastBody(row: ForecastRow) {
  return {
    id: row.id,
    matchId: row.matchId,
    sport: row.sport,
    status: row.status,
    sideA: row.sideA,
    sideB: row.sideB,
    outcomes: row.outcomes.map((outcome) => ({ id: outcome.id, probability: outcome.probability })),
    disclaimer: DISCLAIMER,
    disclaimerUrl: DISCLAIMER_URL,
  }
}

function run(name: string, args: Record<string, unknown>, forecastsOn: boolean): { ok: boolean; body: unknown } {
  if (!toolsFor(forecastsOn).includes(name as ToolName)) {
    return {
      ok: false,
      body: {
        error: 'forecasts_off',
        message: 'Forecast tools are hidden because BOTP_PUBLIC_FORECASTS is not exactly on.',
      },
    }
  }
  if (name === 'ask') {
    return {
      ok: false,
      body: {
        error: 'simulation_limited',
        message:
          'This page does not run ask. The browser simulation has no model and no retrieval index. Use the local MCP server for that tool.',
      },
    }
  }
  if (name === 'search') {
    const query = typeof args.query === 'string' ? args.query : ''
    if (query && (forbidden(query) || !/[a-z0-9]/i.test(fold(query)))) {
      return { ok: false, body: { error: 'invalid_input' } }
    }
    const sport = typeof args.sport === 'string' ? args.sport.trim() : ''
    const list = typeof args.list === 'string' ? args.list.trim() : ''
    const limit = typeof args.limit === 'number' && args.limit >= 1 && args.limit <= 20 ? args.limit : 8
    const hits = people
      .filter((person) => !sport || person.sport === sport)
      .filter((person) => !list || person.list === list)
      .map((person) => ({ person, score: score(person, query) }))
      .filter((row) => row.score > 0)
      .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name))
      .slice(0, limit)
      .map((row) => hit(row.person))
    return { ok: true, body: { query, hits, containsDemoData: true } }
  }
  if (name === 'get_entry') {
    const key = text(args.key, 80)
    if (!key) return { ok: false, body: { error: 'invalid_input' } }
    const folded = fold(key)
    const person = people.find(
      (row) => row.id === key || fold(row.personCode) === folded || fold(row.slug) === folded || fold(row.name) === folded,
    )
    if (!person) return { ok: false, body: { error: 'not_found' } }
    return { ok: true, body: entry(person) }
  }
  if (name === 'compare') {
    const raw = Array.isArray(args.keys)
      ? args.keys.filter((key): key is string => typeof key === 'string')
      : typeof args.keys === 'string'
        ? args.keys.split(',').map((key) => key.trim())
        : []
    const keys = raw.filter(Boolean)
    if (keys.length < 2 || keys.length > 4) return { ok: false, body: { error: 'invalid_input' } }
    const found = keys.map((key) => {
      const folded = fold(key)
      return people.find((row) => row.id === key || fold(row.personCode) === folded || fold(row.slug) === folded) ?? null
    })
    if (found.some((person) => !person)) return { ok: false, body: { error: 'not_found' } }
    return { ok: true, body: { entries: found.map((person) => entry(person!)), containsDemoData: true } }
  }
  if (name === 'get_forecast') {
    const id = typeof args.id === 'string' ? args.id.trim() : ''
    const matchId = typeof args.matchId === 'string' ? args.matchId.trim() : ''
    const row = upcoming.find((item) => (id && (item.id === id || item.matchId === id)) || (matchId && item.matchId === matchId))
    if (!row) return { ok: false, body: { error: 'not_found', disclaimer: DISCLAIMER, disclaimerUrl: DISCLAIMER_URL } }
    return { ok: true, body: forecastBody(row) }
  }
  if (name === 'track_record') {
    const sport = typeof args.sport === 'string' ? args.sport.trim() : ''
    const rows = trackRecord.filter((row) => !sport || row.sport === sport)
    const sample = rows.slice(0, 3).map((row) => forecastBody(row))
    return {
      ok: true,
      body: {
        sport: sport || null,
        scored: rows.length,
        correct: rows.filter((row) => row.correct === true).length,
        sample,
        disclaimer: DISCLAIMER,
        disclaimerUrl: DISCLAIMER_URL,
      },
    }
  }
  return { ok: false, body: { error: 'unknown_tool' } }
}

export type RpcRequest = {
  jsonrpc: '2.0'
  id: number
  method: 'tools/call'
  params: { name: string; arguments: Record<string, unknown> }
}

export type RpcResponse = {
  jsonrpc: '2.0'
  id: number
  result?: { content: { type: 'text'; text: string }[]; isError: boolean }
  error?: { code: number; message: string }
}

export function simulateCall(
  name: string,
  args: Record<string, unknown>,
  options: { forecastsOn: boolean; id?: number },
): { request: RpcRequest; response: RpcResponse } {
  const id = options.id ?? 1
  const request: RpcRequest = {
    jsonrpc: '2.0',
    id,
    method: 'tools/call',
    params: { name, arguments: args },
  }
  if ((FORECAST_TOOLS as readonly string[]).includes(name) && !options.forecastsOn) {
    return {
      request,
      response: {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: 'Forecast tools are off because BOTP_PUBLIC_FORECASTS is not exactly on.' },
      },
    }
  }
  const result = run(name, args, options.forecastsOn)
  return {
    request,
    response: {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(result.body) }],
        isError: !result.ok,
      },
    },
  }
}

export function responseText(response: RpcResponse): string {
  return response.result?.content[0]?.text ?? ''
}
