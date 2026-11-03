import { formValue } from './form'

/** Placeholders for Damon: how many results the trend averages, the fewest needed to draw it, and the gap that breaks the line. */
export const FORM_HISTORY = { window: 5, minPoints: 3, breakAfterDays: 365 } as const

export type HistoryInput = {
  id: number
  eventName: string
  eventDate: string
  outcome?: string | null
  position?: number | null
  opponent?: string | null
  sourceUrl?: string | null
}

export type HistoryPoint = { id: number; date: string; value: number; eventName: string; opponent: string | null; sourceUrl: string; label: string }
export type TrendPoint = { date: string; value: number }

export type FormHistory = {
  points: HistoryPoint[]
  /** Separate runs of the trend line. A long gap with no results starts a new run; nothing is drawn across it. */
  trend: TrendPoint[][]
  left: { noSource: number; noDate: number; noOutcome: number }
  enough: boolean
}

const DAY = 86_400_000
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))

function label(r: HistoryInput): string {
  if (r.outcome === 'win') return 'Win'
  if (r.outcome === 'loss') return 'Loss'
  if (r.outcome === 'draw') return 'Draw'
  return r.position != null ? `Finished ${r.position}` : ''
}

/** Form over time from logged, sourced results only. Nothing is filled in or carried across gaps. */
export function formHistory(results: HistoryInput[], opts = FORM_HISTORY): FormHistory {
  const left = { noSource: 0, noDate: 0, noOutcome: 0 }
  const points: HistoryPoint[] = []
  for (const r of results) {
    if (!r.sourceUrl || !/^https?:\/\//.test(r.sourceUrl)) { left.noSource++; continue }
    if (!isDate(r.eventDate)) { left.noDate++; continue }
    const value = formValue(r)
    if (value == null) { left.noOutcome++; continue }
    points.push({ id: r.id, date: r.eventDate, value, eventName: r.eventName, opponent: r.opponent ?? null, sourceUrl: r.sourceUrl, label: label(r) })
  }
  points.sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
  const runs: HistoryPoint[][] = []
  for (const p of points) {
    const run = runs.at(-1)
    const prev = run?.at(-1)
    if (!run || !prev || Date.parse(p.date) - Date.parse(prev.date) > opts.breakAfterDays * DAY) runs.push([p])
    else run.push(p)
  }
  const trend = runs
    .map((run) =>
      run.flatMap((p, i) => {
        if (i + 1 < opts.minPoints) return []
        const slice = run.slice(Math.max(0, i + 1 - opts.window), i + 1)
        return [{ date: p.date, value: slice.reduce((s, x) => s + x.value, 0) / slice.length }]
      }),
    )
    .filter((t) => t.length >= 2)
  return { points, trend, left, enough: points.length >= opts.minPoints }
}

export type ChartGeometry = { width: number; height: number; dots: { x: number; y: number; p: HistoryPoint }[]; lines: string[]; first: string; last: string }

/** SVG coordinates for the chart. Time runs left to right, so gaps show as gaps. */
export function chartGeometry(h: FormHistory, width = 720, height = 220, pad = 28, padLeft = 52): ChartGeometry | null {
  if (!h.enough) return null
  const t0 = Date.parse(h.points[0].date)
  const t1 = Date.parse(h.points.at(-1)!.date)
  const span = Math.max(t1 - t0, DAY)
  const x = (d: string) => padLeft + ((Date.parse(d) - t0) / span) * (width - padLeft - pad)
  const y = (v: number) => height - pad - v * (height - 2 * pad)
  return {
    width,
    height,
    dots: h.points.map((p) => ({ x: x(p.date), y: y(p.value), p })),
    lines: h.trend.map((run) => run.map((t, i) => `${i ? 'L' : 'M'}${x(t.date).toFixed(1)},${y(t.value).toFixed(1)}`).join(' ')),
    first: h.points[0].date,
    last: h.points.at(-1)!.date,
  }
}
