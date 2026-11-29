import { describe, expect, it } from 'vitest'

import {
  CLAUDE_DESKTOP_CONFIG,
  COMING_SOON_URL,
  DISCLAIMER,
  DISCLAIMER_URL,
  LOCAL_MCP_URL,
  PLAYGROUND_BANNER,
  VSCODE_MCP_CONFIG,
  responseText,
  simulateCall,
  toolsFor,
} from './simulate'

describe('MCP playground simulation', () => {
  it('labels itself as a snapshot simulation and publishes no key', () => {
    expect(PLAYGROUND_BANNER).toMatch(/replies captured from the MCP server/)
    expect(PLAYGROUND_BANNER).toMatch(/not the live MCP server/)
    const configs = `${CLAUDE_DESKTOP_CONFIG}\n${VSCODE_MCP_CONFIG}`
    expect(configs).toContain(COMING_SOON_URL)
    expect(configs).toContain(LOCAL_MCP_URL)
    expect(configs).not.toMatch(/api[_-]?key|authorization|bearer|token/i)
  })

  it('searches the saved fixture and returns JSON-RPC', () => {
    const { request, response } = simulateCall('search', { query: 'Demo Player A', sport: 'snooker' }, { forecastsOn: true })
    expect(request.method).toBe('tools/call')
    expect(request.params.name).toBe('search')
    const body = JSON.parse(responseText(response)) as { hits: { name: string; isDemo: boolean }[] }
    expect(body.hits[0]?.name).toBe('Demo Player A')
    expect(body.hits.every((hit) => hit.isDemo)).toBe(true)
    expect(response.result?.isError).toBe(false)
  })

  it('reads one entry and compares two keys', () => {
    const entry = JSON.parse(responseText(simulateCall('get_entry', { key: 'BOTP-DEMO-SNK-A' }, { forecastsOn: false }).response)) as {
      ok: boolean
      error: string | null
      message: string | null
      entry: { name: string; sourceChunkId: string; officialBody: string | null }
    }
    expect(entry.ok).toBe(true)
    expect(entry.entry.name).toBe('Demo Player A')
    expect(entry.entry.sourceChunkId).toBe('snooker:BOTP-DEMO-SNK-A:structured')
    expect(entry.entry.officialBody).toBe('WST world rankings')
    expect(entry).not.toHaveProperty('noteExcerpts')
    const compared = JSON.parse(
      responseText(
        simulateCall('compare', { keys: ['BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-B'] }, { forecastsOn: false }).response,
      ),
    ) as { entries: { personCode: string }[] }
    expect(compared.entries.map((row) => row.personCode)).toEqual(['BOTP-DEMO-SNK-A', 'BOTP-DEMO-SNK-B'])
  })

  it('keeps the forecast guardrail and hides odds', () => {
    const forecast = simulateCall('get_forecast', { id: 'upcoming-chess-01' }, { forecastsOn: true })
    const text = responseText(forecast.response)
    const body = JSON.parse(text) as { disclaimer: string; disclaimerUrl: string; forecasts: unknown[] }
    expect(body.disclaimer).toBe(DISCLAIMER)
    expect(body.disclaimerUrl).toBe(DISCLAIMER_URL)
    expect(text.toLowerCase()).not.toMatch(/odds|bookmaker|affiliate/)
    const track = responseText(simulateCall('track_record', { sport: 'chess' }, { forecastsOn: true }).response)
    expect(track).toContain(DISCLAIMER)
    expect(track.toLowerCase()).not.toMatch(/odds|bookmaker/)
  })

  it('hides forecast tools unless the public flag is exactly on', () => {
    expect(toolsFor(false)).not.toContain('get_forecast')
    expect(toolsFor(true)).toContain('track_record')
    const hidden = simulateCall('get_forecast', { id: 'upcoming-chess-01' }, { forecastsOn: false })
    expect(hidden.response.error?.message).toMatch(/BOTP_PUBLIC_FORECASTS/)
    expect(hidden.response.result).toBeUndefined()
  })

  it('uses the HTTP envelope for empty calls and an unknown extra property', () => {
    const emptyEntry = simulateCall('get_entry', {}, { forecastsOn: false })
    expect(emptyEntry.response.result?.isError).toBe(true)
    expect(responseText(emptyEntry.response)).toBe("An error occurred invoking 'get_entry'.")
    expect(responseText(emptyEntry.response)).not.toMatch(/"hits"/)

    const emptyCompare = simulateCall('compare', {}, { forecastsOn: false })
    expect(emptyCompare.response.result?.isError).toBe(true)
    expect(responseText(emptyCompare.response)).toBe("An error occurred invoking 'compare'.")

    const extra = JSON.parse(
      responseText(simulateCall('get_entry', { key: 'BOTP-DEMO-SNK-A', extra: 'no' }, { forecastsOn: false }).response),
    ) as { ok: boolean; entry: { name: string } }
    expect(extra.ok).toBe(true)
    expect(extra.entry.name).toBe('Demo Player A')
  })

  it('returns the captured ask refusal from the server', () => {
    const asked = simulateCall('ask', { question: 'Who is best at chess?' }, { forecastsOn: true })
    const body = JSON.parse(responseText(asked.response)) as { ok: boolean; refused: boolean; answer: string }
    expect(body.ok).toBe(true)
    expect(body.refused).toBe(true)
    expect(body.answer).toMatch(/fixture/)
    expect(asked.response.result?.isError).toBe(false)
  })
})
