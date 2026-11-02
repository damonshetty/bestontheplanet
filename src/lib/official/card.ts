import { biggestGap, gapRows, type OfficialList } from './gap'

type FormRow = { personCode: string; name: string; slug: string; rank: number | null; isDemo?: boolean }

export type GapCardInput = {
  sport: string
  sportSlug: string
  formAsOf: string | null
  rows: FormRow[]
  official: OfficialList | null
  siteUrl: string
}

export type GapCard =
  | { ok: true; title: string; name: string; formRank: number; officialRank: number; asOf: string; officialBody: string; sourceUrl: string; pageUrl: string; test: boolean; label: string; text: string }
  | { ok: false; reason: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** The weekly "biggest gap" card. It refuses rather than compare two lists from different dates. */
export function gapCard(input: GapCardInput): GapCard {
  const { official, formAsOf } = input
  if (!official) return { ok: false, reason: `${input.sport}: no official list on file.` }
  if (!formAsOf || !DATE.test(formAsOf)) return { ok: false, reason: `${input.sport}: the form ranking has no as-of date.` }
  if (!DATE.test(official.asOf)) return { ok: false, reason: `${input.sport}: the official list has no as-of date.` }
  if (formAsOf !== official.asOf)
    return { ok: false, reason: `${input.sport}: dates do not match (form ${formAsOf}, official ${official.asOf}). No gap computed.` }
  const top = biggestGap(gapRows(input.rows, official))
  if (!top || top.officialRank == null || top.gap == null) return { ok: false, reason: `${input.sport}: both lists agree, no gap to show.` }
  const demoNames = input.rows.some((r) => r.isDemo)
  const test = official.isTest || demoNames
  const label = `[TEST DATA, DO NOT POST.${demoNames ? ' Names are fictional.' : ''}${official.isTest ? ' Official ranks are invented.' : ''}]`
  const pageUrl = `${input.siteUrl}/form-vs-official/${input.sportSlug}`
  const dir = top.gap > 0 ? 'higher' : 'lower'
  const text = [
    test ? label : null,
    `${input.sport}: biggest gap between form and the official list this week`,
    `${top.name}: number ${top.formRank} on form, number ${top.officialRank} on the ${official.body} (${Math.abs(top.gap)} ${Math.abs(top.gap) === 1 ? 'place' : 'places'} ${dir} on form).`,
    `As of ${official.asOf}. Official source: ${official.sourceUrl}`,
    `Full list: ${pageUrl}`,
  ]
    .filter(Boolean)
    .join('\n')
  return { ok: true, title: `${input.sport}: biggest gap`, name: top.name, formRank: top.formRank, officialRank: top.officialRank, asOf: official.asOf, label, officialBody: official.body, sourceUrl: official.sourceUrl, pageUrl, test, text }
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** A 1200×675 SVG of the card, for Damon to look at. Draft only. */
export function gapCardSvg(card: Extract<GapCard, { ok: true }>): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
<rect width="1200" height="675" fill="#14110f"/>
${card.test ? `<rect width="1200" height="56" fill="#e8b84a"/><text x="600" y="37" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#14110f">${esc(card.label.slice(1, -1))}</text>` : ''}
<text x="80" y="150" font-family="serif" font-size="44" fill="#f3ead8">${esc(card.title)}</text>
<text x="80" y="230" font-family="serif" font-size="60" fill="#e8b84a">${esc(card.name)}</text>
<text x="80" y="340" font-family="sans-serif" font-size="30" fill="#c9bfae">On form</text>
<text x="80" y="430" font-family="serif" font-size="96" fill="#f3ead8">#${card.formRank}</text>
<text x="520" y="340" font-family="sans-serif" font-size="30" fill="#c9bfae">${esc(card.officialBody)}</text>
<text x="520" y="430" font-family="serif" font-size="96" fill="#f3ead8">#${card.officialRank}</text>
<text x="80" y="540" font-family="sans-serif" font-size="24" fill="#c9bfae">As of ${card.asOf} · Official source: ${esc(card.sourceUrl)}</text>
<text x="80" y="590" font-family="sans-serif" font-size="24" fill="#c9bfae">Best on the Planet · ${esc(card.pageUrl)}</text>
</svg>
`
}
