'use client'

import { useState } from 'react'

type LiveState = {
  status: 'idle' | 'loading' | 'done' | 'error'
  text: string
}

export function TryForecastsLive({ endpoint }: { endpoint: string }) {
  const [state, setState] = useState<LiveState>({ status: 'idle', text: '' })
  const base = endpoint.replace(/\/$/, '')

  async function load() {
    if (!base) {
      setState({ status: 'error', text: 'NEXT_PUBLIC_FORECAST_API is not set, so this page will not call a host.' })
      return
    }
    setState({ status: 'loading', text: '' })
    try {
      const response = await fetch(`${base}/forecasts/upcoming`)
      const text = await response.text()
      setState({ status: response.ok ? 'done' : 'error', text })
    } catch {
      setState({ status: 'error', text: 'The forecast API did not answer.' })
    }
  }

  return (
    <div className="prose">
      <p>
        <button type="button" onClick={load}>
          Try it live
        </button>
      </p>
      {state.status === 'loading' ? <p>Asking the public API…</p> : null}
      {state.text ? <pre>{state.text}</pre> : null}
    </div>
  )
}
