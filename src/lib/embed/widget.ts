export type WidgetEntry = { rank: number; name: string; score: number | null; url: string }
export type WidgetData = {
  sport: string
  sportUrl: string
  asOf: string | null
  demo: boolean
  /** True while the site is noindex: the widget says so and asks not to be indexed. */
  private: boolean
  entries: WidgetEntry[]
  credit: { text: string; url: string }
}

export function widgetData(input: {
  sport: string
  slug: string
  asOf: string | null
  baseUrl: string
  rows: { rank: number | null; name: string; slug: string; score: number | null; isDemo?: boolean }[]
  private?: boolean
}): WidgetData {
  const entries = input.rows
    .filter((row): row is typeof row & { rank: number } => row.rank != null)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 10)
  return {
    sport: input.sport,
    sportUrl: `${input.baseUrl}/${input.slug}`,
    asOf: input.asOf,
    demo: input.rows.some((row) => row.isDemo),
    private: input.private ?? true,
    entries: entries.map((row) => ({ rank: row.rank, name: row.name, score: row.score, url: `${input.baseUrl}/${input.slug}/${row.slug}` })),
    credit: { text: 'See the full list on Best on the Planet', url: `${input.baseUrl}/${input.slug}` },
  }
}

const escape = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string)

/** Self-contained HTML: no scripts, no cookies, no external fonts or images. Links open in a new tab. */
export function widgetHtml(data: WidgetData): string {
  const rows = data.entries
    .map(
      (e) =>
        `<li><span class="r">${e.rank}</span><a href="${escape(e.url)}" target="_blank" rel="noopener">${escape(e.name)}</a>${
          e.score != null ? `<span class="s">${e.score.toFixed(1)}</span>` : ''
        }</li>`,
    )
    .join('')
  const date = data.asOf ? new Date(`${data.asOf}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''
  return `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escape(data.sport)} current form top 10</title><style>
:root{color-scheme:light dark}
body{margin:0;font:14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;background:#141210;color:#f6f1e8}
.w{padding:12px 14px;max-width:420px}
h1{font-size:15px;margin:0 0 2px}
.m{color:#cfc4b4;font-size:12px;margin:0 0 8px}
.d{background:#3a2f12;color:#f0c14d;font-size:12px;padding:4px 6px;margin:0 0 8px}
ol{list-style:none;margin:0;padding:0}
li{display:flex;gap:8px;align-items:baseline;padding:5px 0;border-top:1px solid #2c2823}
.r{width:1.6em;color:#f0c14d;font-weight:700;text-align:right}
li a{color:inherit;text-decoration:none;flex:1}
li a:hover,li a:focus{text-decoration:underline}
.s{font-variant-numeric:tabular-nums;color:#cfc4b4}
.f{margin:8px 0 0;font-size:12px;color:#cfc4b4}.c{color:#f0c14d}
@media (prefers-color-scheme:light){body{background:#fff;color:#1b1814}.m,.s{color:#5c554c}li{border-color:#e7e1d8}.f{color:#5c554c}.r,.c{color:#8a6100}.d{background:#fff3cf;color:#6b4b00}}
</style></head><body><div class="w"><h1>${escape(data.sport)}: best right now</h1><p class="m">Current-form top 10${data.entries.length < 10 ? ` (${data.entries.length} ranked so far)` : ''}${date ? ` · ${date}` : ''}</p>${
    data.demo ? '<p class="d">Demonstration test data. Names are fictional.</p>' : ''
  }${data.private ? '<p class="d">Private preview. Not indexed.</p>' : ''}<ol>${rows}</ol><p class="f">${date ? `Updated ${date} · ` : ''}<a class="c" href="${escape(data.credit.url)}" target="_blank" rel="noopener">${escape(data.credit.text)}</a></p></div></body></html>`
}

/** Suggested iframe height so the frame fits the list without blank space. */
export function widgetHeight(data: WidgetData): number {
  return 112 + (data.demo ? 30 : 0) + (data.private ? 30 : 0) + data.entries.length * 31
}

export const EMBED_HEADERS: Record<string, string> = {
  'Cache-Control': 'public, max-age=900',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors *",
  'Referrer-Policy': 'no-referrer',
}

type Env = Record<string, string | undefined>

/** While the site is private (noindex), the widget only exists if BOTP_PUBLIC_WIDGET is exactly 'on'. */
export function embedAllowed(env: Env): boolean {
  const privateSite = env.SITE_NOINDEX !== 'false'
  return privateSite ? env.BOTP_PUBLIC_WIDGET === 'on' : true
}

export const NOINDEX_HEADER = { 'X-Robots-Tag': 'noindex, nofollow' }
