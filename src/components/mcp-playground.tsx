'use client'

import { useMemo, useState } from 'react'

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
  type ToolName,
} from '@/lib/playground/simulate'

function pretty(text: string): string {
  if (!text) return ''
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

const FIELDS: Record<ToolName, { name: string; label: string; placeholder: string }[]> = {
  search: [
    { name: 'query', label: 'Query', placeholder: 'Demo Player A' },
    { name: 'sport', label: 'Sport', placeholder: 'snooker' },
  ],
  get_entry: [{ name: 'key', label: 'Key', placeholder: 'BOTP-DEMO-SNK-A' }],
  compare: [{ name: 'keys', label: 'Keys', placeholder: 'BOTP-DEMO-SNK-A, BOTP-DEMO-SNK-B' }],
  ask: [{ name: 'question', label: 'Question', placeholder: 'Who is best at chess?' }],
  get_forecast: [{ name: 'id', label: 'Forecast or match id', placeholder: 'upcoming-chess-01' }],
  track_record: [{ name: 'sport', label: 'Sport', placeholder: 'chess' }],
}

export function McpPlayground({ forecastsOn }: { forecastsOn: boolean }) {
  const tools = toolsFor(forecastsOn)
  const [tool, setTool] = useState<ToolName>(tools[0] ?? 'search')
  const [values, setValues] = useState<Record<string, string>>({
    query: 'Demo Player A',
    sport: 'snooker',
    key: 'BOTP-DEMO-SNK-A',
    keys: 'BOTP-DEMO-SNK-A, BOTP-DEMO-SNK-B',
    question: 'Who is best at chess?',
    id: 'upcoming-chess-01',
  })
  const [ran, setRan] = useState(false)

  const exchange = useMemo(() => {
    const args: Record<string, unknown> = {}
    for (const field of FIELDS[tool]) {
      const value = values[field.name]?.trim() ?? ''
      if (!value) continue
      args[field.name] = field.name === 'keys' ? value.split(',').map((part) => part.trim()) : value
    }
    return simulateCall(tool, args, { forecastsOn })
  }, [forecastsOn, tool, values])

  return (
    <div className="playground">
      <p className="flag">{PLAYGROUND_BANNER}</p>
      <form
        className="filters"
        onSubmit={(event) => {
          event.preventDefault()
          setRan(true)
        }}
      >
        <label>
          Tool
          <select value={tool} onChange={(event) => { setTool(event.target.value as ToolName); setRan(false) }}>
            {tools.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </select>
        </label>
        {FIELDS[tool].map((field) => (
          <label key={field.name}>
            {field.label}
            <input
              value={values[field.name] ?? ''}
              placeholder={field.placeholder}
              onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))}
            />
          </label>
        ))}
        <button type="submit">Run this simulation</button>
      </form>
      {ran ? (
        <>
          <h2>JSON-RPC request</h2>
          <pre className="rpc">{JSON.stringify(exchange.request, null, 2)}</pre>
          <h2>JSON-RPC response</h2>
          <pre className="rpc">{JSON.stringify(exchange.response, null, 2)}</pre>
          <h2>Tool result</h2>
          <pre className="rpc">{pretty(responseText(exchange.response)) || JSON.stringify(exchange.response.error, null, 2)}</pre>
          {tool === 'get_forecast' || tool === 'track_record' ? (
            <p>
              {DISCLAIMER}{' '}
              <a href={DISCLAIMER_URL}>BeGambleAware</a>
            </p>
          ) : null}
          {tool === 'ask' ? (
            <p>Ask stays on the local MCP server. This page only shows why the browser does not answer it.</p>
          ) : null}
        </>
      ) : (
        <p className="meta">Choose a tool and run it. Nothing is sent off this page.</p>
      )}
      <h2>Client config</h2>
      <p>
        The public URL <code>{COMING_SOON_URL}</code> is marked coming soon. It is not live. The local
        docker compose server is <code>{LOCAL_MCP_URL}</code>. Neither config contains a key.
      </p>
      <h3>Claude Desktop, coming soon</h3>
      <pre className="rpc">{CLAUDE_DESKTOP_CONFIG}</pre>
      <h3>VS Code, local docker compose</h3>
      <pre className="rpc">{VSCODE_MCP_CONFIG}</pre>
    </div>
  )
}
