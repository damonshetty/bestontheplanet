'use client'

import { useState } from 'react'

type LiveState = {
  status: 'idle' | 'loading' | 'done' | 'error'
  text: string
  source: string
}

/**
 * Asks the forecast API for its upcoming rows. With no hosted API configured it
 * reads the same answer baked into the static copy, and says so.
 */
export function TryForecastsLive({ endpoint, baked }: { endpoint: string; baked: string }) {
  const [state, setState] = useState<LiveState>({ status: 'idle', text: '', source: '' })
  const base = endpoint.replace(/\/$/, '')
  const url = base ? `${base}/forecasts/upcoming` : baked
  const source = base ? 'the hosted forecast API' : 'the snapshot baked into this site'

  async function load() {
    setState({ status: 'loading', text: '', source })
    try {
      const response = await fetch(url, { headers: { Accept: 'application/json' } })
      const body = await response.text()
      let text = body
      try {
        text = JSON.stringify(JSON.parse(body), null, 2)
      } catch {
        // keep the raw body
      }
      setState({ status: response.ok ? 'done' : 'error', text, source })
    } catch {
      setState({ status: 'error', text: 'The forecast data did not load.', source })
    }
  }

  return (
    <div className="prose">
      <p>
        <button type="button" onClick={load}>
          Try it live
        </button>{' '}
        <span className="meta">
          Sends <code>GET {url}</code>
        </span>
      </p>
      {state.status === 'loading' ? <p role="status">Asking {state.source}…</p> : null}
      {state.status === 'done' ? <p role="status">Answer from {state.source}:</p> : null}
      {state.text ? <pre className="scroll-x">{state.text}</pre> : null}
    </div>
  )
}
