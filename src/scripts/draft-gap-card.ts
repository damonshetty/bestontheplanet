import 'dotenv/config'

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { db, readRows } from '../lib/data'
import { ukDay } from '../lib/format'
import { gapCard, gapCardSvg } from '../lib/official/card'
import { OFFICIAL_SPORTS, officialList } from '../lib/official/load'
import { siteUrl } from '../lib/site'
import { pickFreshest } from '../lib/snapshots'

/** Weekly "biggest gap" cards, written to data/drafts/ (git-ignored). It never posts anything. */
async function main() {
  const payload = await db()
  const stamp = new Date().toISOString().slice(0, 10)
  const dir = path.resolve('data/drafts')
  await mkdir(dir, { recursive: true })
  const parts: string[] = []
  for (const slug of OFFICIAL_SPORTS) {
    const cat = (await payload.find({ collection: 'categories', where: { slug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })).docs[0]
    if (!cat) continue
    const snaps = await payload.find({ collection: 'ranking-snapshots', where: { category: { equals: cat.id } }, sort: '-asOf', limit: 24, depth: 0, overrideAccess: true })
    const current = pickFreshest(snaps.docs.map((doc) => ({ doc, asOf: ukDay(doc.asOf) ?? '', computedAt: String(doc.computedAt ?? '') })))
    const demo = Boolean(current?.doc.containsDemoData)
    const card = gapCard({
      sport: String(cat.name),
      sportSlug: slug,
      formAsOf: current?.asOf || null,
      rows: readRows(current?.doc.ranked).map((r) => ({ ...r, isDemo: demo || r.isDemo })),
      official: officialList(slug),
      siteUrl: siteUrl(),
    })
    if (!card.ok) {
      parts.push(`## ${cat.name}\n\nNo card: ${card.reason}`)
      continue
    }
    const svg = path.join(dir, `gap-${slug}-${stamp}.svg`)
    await writeFile(svg, gapCardSvg(card))
    parts.push(`## ${cat.name}\n\n${card.text}\n\nImage: ${path.relative(process.cwd(), svg)}`)
  }
  const file = path.join(dir, `gap-${stamp}.md`)
  await writeFile(file, `# DRAFT ONLY. Not posted. Needs Damon's yes.\n\n${parts.join('\n\n---\n\n')}\n`)
  console.log(file)
  process.exit(0)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
