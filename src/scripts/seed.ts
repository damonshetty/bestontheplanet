import type { RequiredDataFromCollectionSlug } from 'payload'

import { categoryCopy, methods } from '../seed/methods'
import { DEMO_AS_OF, EARLIER_AS_OF, hubs, matches, people, races, sources } from '../seed/catalogue'
import { recomputeCategory } from '../lib/recompute'
import { slugify } from '../lib/text'

import { scriptPayload } from './payload'

async function main() {
  const payload = await scriptPayload()
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password || password.length < 12) {
    throw new Error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in .env.')
  }

  const existingUsers = await payload.find({ collection: 'users', limit: 1, overrideAccess: true })
  if (existingUsers.totalDocs === 0) {
    await payload.create({
      collection: 'users',
      data: { email, password, name: 'Damon S' },
      overrideAccess: true,
    })
    console.log(`Created admin user ${email}.`)
  } else {
    console.log('Admin user already exists.')
  }

  const sourceIds = new Map<string, number>()
  for (const source of sources) {
    const found = await payload.find({
      collection: 'sources',
      where: { url: { equals: source.url } },
      limit: 1,
      overrideAccess: true,
    })
    const doc =
      found.docs[0] ??
      (await payload.create({
        collection: 'sources',
        data: source,
        overrideAccess: true,
      }))
    sourceIds.set(source.url, doc.id)
  }

  const categoryIds = new Map<string, number>()
  for (const hub of hubs) {
    categoryIds.set(hub.slug, await ensureCategory(payload, {
      name: hub.name,
      slug: hub.slug,
      kind: 'hub',
      summary: hub.summary,
      status: 'draft',
      phase: 'launch',
    }))
  }
  for (const hub of hubs) {
    if (!('parent' in hub) || !hub.parent) continue
    await payload.update({
      collection: 'categories',
      id: categoryIds.get(hub.slug) as number,
      data: { parent: categoryIds.get(hub.parent) },
      overrideAccess: true,
    })
  }

  for (const [slug, copy] of Object.entries(categoryCopy)) {
    const config = methods[slug as keyof typeof methods]
    const id = await ensureCategory(payload, {
      name: copy.name,
      slug,
      kind: 'ranking',
      summary: copy.summary,
      status: 'draft',
      phase: 'launch',
      objectivity: copy.objectivity,
      parent: categoryIds.get(copy.parent),
      windowMonths: config.windowMonths,
      decayHalfLifeMonths: config.decayHalfLifeMonths,
      minActivity: config.minActivity,
      scoringConfig: config,
      approvedSources: [sourceIds.get('https://example.com/demo'), sourceIds.get('https://cricsheet.org/'), sourceIds.get('https://www.wikidata.org/')].filter(
        (value): value is number => typeof value === 'number',
      ),
    })
    categoryIds.set(slug, id)
  }

  for (const [slug, config] of Object.entries(methods)) {
    const versionSlug = `${slug}-form-v0-2-0-draft`
    const found = await payload.find({
      collection: 'methodology-versions',
      where: { slug: { equals: versionSlug } },
      limit: 1,
      overrideAccess: true,
    })
    const data = {
      name: `${categoryCopy[slug].name} Form`,
      slug: versionSlug,
      versionLabel: '0.2.0-draft',
      category: requiredId(categoryIds, slug),
      status: 'draft' as const,
      summary: config.notes.join('\n\n'),
      changelog: [
        {
          date: '2026-10-24',
          note: 'Draft 0.1.0 opened from the project plan. Weights are not approved. No real results are included.',
        },
        {
          date: '2026-10-24',
          note: 'Draft 0.2.0 adds Glicko-2 rating deviation and 95% bands, margin of victory for snooker frames and darts legs, Plackett-Luce for Formula 1, cricket format and role weights, and chess time-control weights with a Davidson draw term. Starting parameters are published here. The forecast retune job may register a later model only when held-out log loss falls by at least 0.01 on at least two events. It does not rewrite this methodology version.',
        },
        ...(slug === 'cricket' || slug === 'chess'
          ? [
              {
                date: '2026-10-25',
                note:
                  slug === 'cricket'
                    ? 'Study version 0.3.0-draft fits a home-advantage offset on earlier matches (a neutral venue stays at 0), keeps a separate Elo track per format shrunk toward the pooled rating, and adds a Davidson draw term for Tests. This published page stays 0.2.0-draft. The study numbers stay off the public site.'
                    : 'Study version 0.3.0-draft fits White’s first-move offset and a Davidson draw parameter that can rise with the rating level, using earlier games only. This published page stays 0.2.0-draft. The study numbers stay off the public site.',
              },
            ]
          : []),
      ],
      config,
    }
    const version = found.docs[0]
      ? await payload.update({
          collection: 'methodology-versions',
          id: found.docs[0].id,
          data,
          overrideAccess: true,
        })
      : await payload.create({ collection: 'methodology-versions', data, overrideAccess: true })
    await payload.update({
      collection: 'categories',
      id: categoryIds.get(slug) as number,
      data: { methodologyVersion: version.id },
      overrideAccess: true,
    })
  }

  const demo = await payload.find({
    collection: 'people',
    where: { personCode: { equals: 'BOTP-DEMO-SNK-A' } },
    limit: 1,
    overrideAccess: true,
  })
  if (demo.totalDocs > 0) {
    console.log('Demonstration people already exist. Skipping result seed.')
  } else {
    const personIds = new Map<string, number>()
    for (const entry of people) {
      const created = await payload.create({
        collection: 'people',
        overrideAccess: true,
        data: {
          personCode: entry.personCode,
          name: entry.name,
          slug: entry.slug,
          aliases: entry.aliases.map((alias) => ({ alias })),
          nationality: entry.nationality,
          bornOn: entry.bornOn,
          status: entry.status,
          categories: [categoryIds.get(entry.category) as number],
          isDemo: true,
          summary:
            'Fictional demonstration record. Not a real person, and not a real result. Remove every demo row with npm run clear-demo.',
        },
      })
      personIds.set(entry.personCode, created.id)
    }

    for (const match of matches) {
      await createHeadToHead(payload, categoryIds, personIds, match)
    }
    for (const race of races) {
      await createRace(payload, categoryIds, personIds, race)
    }
    console.log('Seeded fictional demonstration people, events and results.')
  }

  await syncDemoProfiles(payload)
  await ensureWeeklyBasis(payload)

  const snapshots = await payload.find({
    collection: 'ranking-snapshots',
    where: { containsDemoData: { equals: true } },
    limit: 1,
    overrideAccess: true,
  })
  if (snapshots.totalDocs === 0) {
    for (const slug of Object.keys(methods)) {
      const earlier = await recomputeCategory(payload, { categorySlug: slug, asOf: EARLIER_AS_OF, kind: 'weekly' })
      const latest = await recomputeCategory(payload, { categorySlug: slug, asOf: DEMO_AS_OF })
      console.log(
        `${slug}: snapshot ${earlier.id} then ${latest.id}, ${latest.ranked} ranked, ${latest.provisional} provisional.`,
      )
    }
  } else {
    console.log('Demonstration snapshots already exist. Run npm run recompute to add another.')
  }

  const { ensureDemoForecasts } = await import('../lib/predictions/demo-seed')
  await ensureDemoForecasts(payload)

  const { syncQuizQuestions } = await import('../lib/play/quiz-store')
  const quiz = await syncQuizQuestions(payload)
  console.log(`Synced ${quiz.written} quiz questions. ${quiz.skipped} editor-locked rows were left alone.`)

  process.exit(0)
}

async function ensureCategory(
  payload: Awaited<ReturnType<typeof scriptPayload>>,
  data: RequiredDataFromCollectionSlug<'categories'>,
): Promise<number> {
  const found = await payload.find({
    collection: 'categories',
    where: { slug: { equals: data.slug } },
    limit: 1,
    overrideAccess: true,
  })
  if (found.docs[0]) {
    const updated = await payload.update({
      collection: 'categories',
      id: found.docs[0].id,
      data,
      overrideAccess: true,
    })
    return updated.id
  }
  const created = await payload.create({ collection: 'categories', data, overrideAccess: true })
  return created.id
}

async function syncDemoProfiles(payload: Awaited<ReturnType<typeof scriptPayload>>) {
  for (const entry of people) {
    const found = await payload.find({
      collection: 'people',
      where: { personCode: { equals: entry.personCode } },
      limit: 1,
      overrideAccess: true,
    })
    const doc = found.docs[0]
    if (!doc) continue
    await payload.update({
      collection: 'people',
      id: doc.id,
      overrideAccess: true,
      data: {
        nationality: entry.nationality,
        bornOn: entry.bornOn,
        aliases: entry.aliases.map((alias) => ({ alias })),
      },
    })
  }
  console.log('Synced fictional nationalities, birth dates and nicknames onto demonstration people.')
}

async function ensureWeeklyBasis(payload: Awaited<ReturnType<typeof scriptPayload>>) {
  const categories = await payload.find({
    collection: 'categories',
    where: { kind: { equals: 'ranking' } },
    limit: 50,
    depth: 0,
    overrideAccess: true,
  })
  for (const category of categories.docs) {
    const snaps = await payload.find({
      collection: 'ranking-snapshots',
      where: { category: { equals: category.id } },
      sort: 'asOf',
      limit: 20,
      depth: 0,
      overrideAccess: true,
    })
    if (snaps.docs.length < 2) continue
    if (snaps.docs.some((snapshot) => snapshot.kind === 'weekly')) continue
    const earliest = snaps.docs[0]
    await payload.update({
      collection: 'ranking-snapshots',
      id: earliest.id,
      overrideAccess: true,
      data: { kind: 'weekly' },
    })
    console.log(`Marked the earliest ${category.slug} snapshot as the weekly basis.`)
  }
}

function requiredId(map: Map<string, number>, key: string): number {
  const id = map.get(key)
  if (id == null) throw new Error(`Missing id for ${key}.`)
  return id
}

async function createHeadToHead(
  payload: Awaited<ReturnType<typeof scriptPayload>>,
  categoryIds: Map<string, number>,
  personIds: Map<string, number>,
  match: (typeof matches)[number],
) {
  const eventSlug = slugify(`${match.category} ${match.name} ${match.date}`)
  const event = await payload.create({
    collection: 'events',
    overrideAccess: true,
    data: {
      name: match.name,
      slug: eventSlug,
      category: requiredId(categoryIds, match.category),
      startDate: match.date,
      tier: match.tier,
      isDemo: true,
      notes: 'Fictional demonstration event.',
    },
  })
  const status = match.status ?? 'verified'
  const sourceUrl = `https://example.com/demo/${match.category}/${eventSlug}`
  const secondSourceUrl = status === 'pending' ? undefined : `${sourceUrl}/check`
  const sides = match.draw
    ? [
        { person: match.winner, opponent: match.loser, outcome: 'draw' as const },
        { person: match.loser, opponent: match.winner, outcome: 'draw' as const },
      ]
    : [
        { person: match.winner, opponent: match.loser, outcome: 'win' as const },
        { person: match.loser, opponent: match.winner, outcome: 'loss' as const },
      ]
  for (const side of sides) {
    await payload.create({
      collection: 'results',
      overrideAccess: true,
      data: {
        category: requiredId(categoryIds, match.category),
        event: event.id,
        person: requiredId(personIds, side.person),
        opponent: requiredId(personIds, side.opponent),
        outcome: side.outcome,
        margin: match.margin,
        timeControl: match.timeControl,
        sourceUrl,
        secondSourceUrl,
        checkedOn: match.date,
        status,
        isDemo: true,
        notes: 'Fictional demonstration result. Not a real match.',
      },
    })
  }
}

async function createRace(
  payload: Awaited<ReturnType<typeof scriptPayload>>,
  categoryIds: Map<string, number>,
  personIds: Map<string, number>,
  race: (typeof races)[number],
) {
  const eventSlug = slugify(`${race.category} ${race.name} ${race.date}`)
  const event = await payload.create({
    collection: 'events',
    overrideAccess: true,
    data: {
      name: race.name,
      slug: eventSlug,
      category: requiredId(categoryIds, race.category),
      startDate: race.date,
      tier: race.tier,
      isDemo: true,
      notes: 'Fictional demonstration event.',
    },
  })
  const sourceUrl = `https://example.com/demo/${race.category}/${eventSlug}`
  for (const finisher of race.finishers) {
    await payload.create({
      collection: 'results',
      overrideAccess: true,
      data: {
        category: requiredId(categoryIds, race.category),
        event: event.id,
        person: requiredId(personIds, finisher.person),
        position: finisher.position,
        score: finisher.score,
        cricketFormat: race.cricketFormat,
        cricketRole: race.cricketRole,
        sourceUrl,
        secondSourceUrl: `${sourceUrl}/check`,
        checkedOn: race.date,
        status: 'verified',
        isDemo: true,
        notes: 'Fictional demonstration result. Not a real finish.',
      },
    })
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
