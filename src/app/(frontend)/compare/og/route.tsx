import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { ImageResponse } from 'next/og'

import { loadComparison } from '@/lib/compare/load'
import type { CompareSearchParams } from '@/lib/compare/refs'
import { forecastsPublic } from '@/lib/settings'
import { isNoindex } from '@/lib/site'

export const runtime = 'nodejs'

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

function shorten(name: string): string {
  return name.length > 32 ? `${name.slice(0, 31).trimEnd()}…` : name
}

async function font(file: string): Promise<ArrayBuffer> {
  const buffer = await readFile(path.join(process.cwd(), 'node_modules', file))
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const search: CompareSearchParams = {
    p: url.searchParams.getAll('p'),
    a: url.searchParams.get('a') ?? undefined,
    b: url.searchParams.get('b') ?? undefined,
    c: url.searchParams.get('c') ?? undefined,
    d: url.searchParams.get('d') ?? undefined,
  }
  const loaded = await loadComparison(search)
  const [sans, sansBold, condensed] = await Promise.all([
    font('@fontsource/source-sans-3/files/source-sans-3-latin-400-normal.woff'),
    font('@fontsource/source-sans-3/files/source-sans-3-latin-700-normal.woff'),
    font('@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff'),
  ])
  const demo = loaded.players.some((player) => player.isDemo)
  const showForecast = forecastsPublic()
  const match = showForecast && loaded.forecast.kind === 'match' ? loaded.forecast : null
  const order = showForecast && loaded.forecast.kind === 'order' ? loaded.forecast : null
  const image = new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: '#100e0c',
          color: '#f6f1e8',
          padding: '56px 64px',
        }}
      >
        <div style={{ width: 168, height: 8, background: '#f0c14d' }} />
        <div
          style={{
            marginTop: 28,
            fontFamily: 'Barlow Condensed',
            fontSize: 28,
            letterSpacing: 3,
            color: '#f0c14d',
          }}
        >
          BEST ON THE PLANET
        </div>
        <div style={{ marginTop: 8, fontFamily: 'Barlow Condensed', fontSize: 72, lineHeight: 1 }}>Compare</div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 36, gap: 18 }}>
          {loaded.players.length === 0 ? (
            <div style={{ fontFamily: 'Source Sans 3', fontSize: 36, color: '#cfc4b4' }}>Two to four players</div>
          ) : (
            loaded.players.map((player) => {
              const chance = match?.outcomes.find((outcome) => outcome.personId === player.personCode)
              const place = order?.places.find((entry) => entry.personId === player.personCode)
              return (
                <div key={player.ref.key} style={{ display: 'flex', alignItems: 'center' }}>
                  <div style={{ width: 18, height: 18, background: player.stroke }} />
                  <div style={{ marginLeft: 18, fontFamily: 'Source Sans 3', fontSize: 40, fontWeight: 700, color: player.stroke }}>
                    {shorten(player.name)}
                  </div>
                  <div style={{ marginLeft: 'auto', fontFamily: 'Barlow Condensed', fontSize: 36, color: '#f6f1e8' }}>
                    {chance ? percent(chance.probability) : place ? `${place.place}` : player.categoryName}
                  </div>
                </div>
              )
            })
          )}
        </div>
        <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', fontFamily: 'Source Sans 3', fontSize: 24, color: '#cfc4b4' }}>
          <div>{demo ? 'Fictional demonstration' : order ? 'Predicted finishing order' : 'Current form'}</div>
          <div>bestontheplanet.org</div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: 'Source Sans 3', data: sans, weight: 400, style: 'normal' },
        { name: 'Source Sans 3', data: sansBold, weight: 700, style: 'normal' },
        { name: 'Barlow Condensed', data: condensed, weight: 600, style: 'normal' },
      ],
      headers: {
        'Cache-Control': 'public, max-age=300',
        ...(isNoindex() ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
      },
    },
  )
  return image
}
