import { WIKIDATA_CREDIT } from '@/importers/policy'
import { LAUNCH_SPORTS } from '@/lib/sports'
import { categoryCopy, methodVersionSlug, methods, METHOD_VERSION } from '@/seed/methods'
import type { ScoringConfig } from '@/lib/scoring/types'

import { GLICKO_PROMOTION_RESEARCH } from '@/lib/live/champions'

import { chessCoverage, cricketCoverage } from './coverage'
import {
  chessDatesRerun,
  coinFlip020,
  coinFlip030,
  formatSlices020,
  heldOut020,
  heldOut030,
  heldOutGain030,
  lockedTrackScore,
  longCricket020,
  serviceChampion,
  serviceChampionMetrics,
  SOURCE_COMMITS,
  trackForecastModels,
  calibrationLimitation,
  calibrationMetrics,
  walkForward020,
  walkForward030,
  type TrackChampion,
} from './metrics'
import { measured, notMeasured, readRepoJson, type CardMetric, type MetricSource } from './repo'

export type CardSource = {
  name: string
  licence: string
  usedFor: string
  url?: string
}

export type ModelCard = {
  slug: string
  kind: 'score-method' | 'site-forecast' | 'service-forecast'
  name: string
  version: string
  sport: string | null
  role: string
  publicOnSite: boolean
  methodologyHref: string | null
  related: { href: string; label: string }[]
  intendedUse: string[]
  outOfScope: string[]
  inputs: string[]
  dataSources: CardSource[]
  window: string
  metrics: CardMetric[]
  limitations: string[]
  fairness: string[]
  versioning: string[]
  approval: string[]
}

const GAMBLING_LIMIT =
  'It is not for gambling. It does not offer a selection, a price, or a link to a gambling company.'

function percent(weight: number, total: number): string {
  return `${Math.round((weight / total) * 100)}%`
}

function inputLines(config: ScoringConfig): string[] {
  const total = config.inputs.reduce((sum, input) => sum + input.weight, 0)
  return config.inputs.map((input) => `${input.label}: draft weight ${percent(input.weight, total)}.`)
}

function scoreWindow(config: ScoringConfig): string {
  const deviation = config.uncertainty
    ? `Rating deviation starts at ${config.uncertainty.initialDeviation}.`
    : 'Rating deviation is not set on this method.'
  return `${config.windowMonths} months, half-life ${config.decayHalfLifeMonths} months. Minimum activity ${config.minActivity} verified results. The point rating starts at ${config.elo.initial}, K ${config.elo.kFactor}, scale ${config.elo.scale}. ${deviation}`
}

function noteMatching(notes: string[], pattern: RegExp): string[] {
  return notes.filter((note) => pattern.test(note))
}

function fideHeader(): { listMonth: string; publishedOn: string; activePlayers: number; sourcePage: string; body: string } {
  return readRepoJson('data/official-ranks/fide-standard.json')
}

function cricketSources(): CardSource[] {
  const coverage = cricketCoverage()
  return [
    {
      name: 'Cricsheet',
      licence: `${coverage.licence.name}. ${coverage.licence.credit}`,
      usedFor: 'Men’s international match results used in the backtest file. A row still needs a second source before it counts on the public ranking.',
      url: coverage.licence.uri,
    },
  ]
}

function chessSources(includeFide: boolean): CardSource[] {
  const coverage = chessCoverage()
  const fide = fideHeader()
  const sources: CardSource[] = [
    {
      name: 'Lichess broadcasts',
      licence: `${coverage.licence.name}. ${coverage.licence.credit}`,
      usedFor: 'Classical broadcast games in the chess backtest file. Movetext is not stored.',
      url: coverage.licence.uri,
    },
    {
      name: 'Wikidata',
      licence: WIKIDATA_CREDIT,
      usedFor: 'An identifier lead only. It is not a result, and Wikipedia text is not copied.',
      url: 'https://www.wikidata.org/',
    },
  ]
  if (includeFide) {
    sources.push({
      name: 'FIDE standard rating list',
      licence: 'The file does not record a licence, so none is stated here.',
      usedFor: `${fide.body}, list month ${fide.listMonth}, published ${fide.publishedOn}, ${fide.activePlayers.toLocaleString('en-GB')} active players. The official-rating input uses this list. The broadcast Elos in the backtest are not written into that input.`,
      url: fide.sourcePage,
    })
  }
  return sources
}

function cricketFairness(): string[] {
  const coverage = cricketCoverage()
  const { test, odi, t20, other } = coverage.byFormat
  const mens = noteMatching(coverage.notes, /men|afghanistan|league/i)
  return [
    `The current backtest file ${coverage.file} was checked on ${coverage.checkedOn}. It holds ${coverage.records.toLocaleString('en-GB')} matches from ${coverage.from} to ${coverage.to}, of which ${coverage.scoreable.toLocaleString('en-GB')} are scoreable. By format: Test ${test.toLocaleString('en-GB')}, ODI ${odi.toLocaleString('en-GB')}, T20 ${t20.toLocaleString('en-GB')}${other ? `, other ${other}` : ''}.`,
    ...mens,
    'The parser in src/lib/backtests/cricket.ts keeps a match only when its gender is male, its type is international, and its format matches Test, ODI or T20. Women’s cricket and league cricket are not in this file. How many files were dropped is not stored, so that count is not yet measured.',
    'The scored October 2026 study is a smaller file than the one counted above. Format rows in the evaluation table are from that scored study, not from the later file.',
  ]
}

function chessFairness(): string[] {
  const coverage = chessCoverage()
  const draws = coverage.byOutcome.draw ?? 0
  const kept = noteMatching(coverage.notes, /classical|2500|rapid/i)
  return [
    `The current backtest file ${coverage.file} was checked on ${coverage.checkedOn}. It holds ${coverage.records.toLocaleString('en-GB')} games from ${coverage.from} to ${coverage.to}, across ${coverage.events.toLocaleString('en-GB')} events. ${coverage.classical.toLocaleString('en-GB')} are marked classical.`,
    `${coverage.womensGames.toLocaleString('en-GB')} games in ${coverage.womensEvents.toLocaleString('en-GB')} events have “women” in the event name or the source URL. The other ${ (coverage.records - coverage.womensGames).toLocaleString('en-GB') } games do not. Open and women’s lists are not split, so one rating covers both.`,
    `${draws.toLocaleString('en-GB')} games are draws. White-win and Black-win counts are in the file as outcome win ${ (coverage.byOutcome.win ?? 0).toLocaleString('en-GB') } and loss ${ (coverage.byOutcome.loss ?? 0).toLocaleString('en-GB') }, from White’s point of view.`,
    ...kept,
  ]
}

function draftApproval(name: string): string[] {
  return [
    `${name} is a draft. The weights are not approved, and the seed does not name an outside reviewer.`,
    'A change to this ranking method is an editorial change. It does not by itself change a forecast that is already locked.',
    'A forecast version is stored only when held-out log loss improves by at least 0.01 on at least two events. That rule is promotionAllowed in src/lib/predictions/tune.ts. Putting a version on the public forecast page is a separate decision.',
  ]
}

function scoreCard(sport: keyof typeof methods): ModelCard {
  const config = methods[sport]
  const name = `${categoryCopy[sport].name} Form`
  const slug = methodVersionSlug(sport, config.version)
  const publicOnSite = (LAUNCH_SPORTS as readonly string[]).includes(sport)
  const metrics: CardMetric[] = []
  const limitations: string[] = [
    'These weights are a draft. Missing inputs are left out and the other weights are rescaled. Missing is never treated as zero.',
  ]
  if (sport === 'cricket' || sport === 'chess') {
    metrics.push(walkForward020(sport), heldOut020(sport), coinFlip020(sport), ...formatSlices020(sport))
    if (sport === 'cricket') {
      metrics.push(longCricket020())
      limitations.push(
        'The forecast built from this method is only a modest improvement on a coin flip in the October 2026 study. The numbers are in the table.',
      )
    }
    if (sport === 'chess') {
      metrics.push(heldOut030('chess', 'v020'))
      limitations.push(
        'On the October 2026 walk-forward, this version’s log loss was worse than the three-way coin. Chess forecasts on the site have since moved to 0.3.0-draft. This ranking method has not.',
      )
    }
    metrics.push(
      notMeasured(
        'Ranking quality',
        'No rank-correlation or ordering metric has been published for this method. The table is the forecast evaluation of the same parameters.',
      ),
    )
  } else {
    metrics.push(
      notMeasured(
        'Backtest',
        'No backtest file has been scored for this sport. Snooker, darts and Formula 1 are not on the public site.',
      ),
    )
    limitations.push('There is no measured accuracy for this draft. The public site does not show this ranking.')
  }
  const related =
    sport === 'cricket'
        ? [{ href: '/methodology/model-cards/cricket-0-3-0-draft', label: 'Live cricket forecast card' }]
      : sport === 'chess'
        ? [{ href: '/methodology/model-cards/chess-0-4-0-draft', label: 'Live chess forecast card' }]
        : []
  return {
    slug,
    kind: 'score-method',
    name,
    version: config.version,
    sport,
    role: config.status,
    publicOnSite,
    // The snapshot saves /methodology/[slug] only for a launch sport. Snooker, darts and Formula 1 have a card and no method page.
    methodologyHref: publicOnSite ? `/methodology/${slug}` : null,
    related,
    intendedUse: [
      `A draft current-form order for ${categoryCopy[sport].name}. It answers who is playing well inside a rolling window, on verified results.`,
      'It is a demonstration of the method. It is not an official ranking and it is not an endorsement.',
    ],
    outOfScope: [
      GAMBLING_LIMIT,
      'It is not a career total, an official points table, or a comment on character or health.',
      'It is not a forecast of a single match. Match probabilities, where they exist, are a separate model.',
    ],
    inputs: inputLines(config),
    dataSources:
      sport === 'cricket'
        ? cricketSources()
        : sport === 'chess'
          ? chessSources(true)
          : [
              {
                name: 'Hand log',
                licence: 'No licensed feed is imported for this sport.',
                usedFor: config.notes.find((note) => /not scraped|logged by hand|not collected/i.test(note)) ?? 'Results would be logged by hand from a page the project is allowed to use.',
              },
            ],
    window: scoreWindow(config),
    metrics,
    limitations,
    fairness:
      sport === 'cricket'
        ? cricketFairness()
        : sport === 'chess'
          ? chessFairness()
          : [
              'Open and women’s, or men’s and women’s, lists are not split where the method notes say so. No coverage count has been measured, because there is no backtest file.',
            ],
    versioning: [
      `Published label ${config.version}. The slug is ${slug}.`,
      '0.2.0-draft adds a Glicko-2 rating deviation beside the Elo point rating. The deviation widens during a layoff and pulls a forecast toward even. It does not invent a result.',
    ],
    approval: draftApproval(name),
  }
}

function forecastWindow(model: TrackChampion): string {
  return `${model.windowMonths} months, half-life ${model.halfLifeMonths} months. Elo starts at ${model.elo.initial}, K ${model.elo.kFactor}, scale ${model.elo.scale}. Deviation starts at ${model.deviation.initial}, volatility ${model.deviation.volatility}, tau ${model.deviation.tau}, one rating period every ${model.deviation.ratingPeriodDays} days.`
}

function glickoHeldOutMetric(sport: 'cricket' | 'chess'): CardMetric {
  const row = GLICKO_PROMOTION_RESEARCH[sport]
  return measured(
    'Held-out Glicko-2, December 2026 study',
    { counted: row.heldOutN, accuracy: row.accuracy, brier: row.brier, logLoss: row.logLoss },
    {
      file: 'data/live/track.json',
      command: 'PR #83 walk-forward study',
      commit: 'cb3a011717e77c418383a319736083f6c3de84ea',
      date: '2026-12-31',
      detail: `Walk-forward on ${row.heldOutN} ${sport === 'cricket' ? 'matches' : 'games'} from ${row.heldOutFrom} to ${row.heldOutTo}. Log-loss gain ${row.gain.toFixed(4)} versus the previous champion, paired bootstrap 95% interval ${row.gainLow.toFixed(4)} to ${row.gainHigh.toFixed(4)}.`,
    },
  )
}

function siteForecastCard(model: TrackChampion): ModelCard {
  const sport = model.sport as 'cricket' | 'chess'
  const slug = model.id.replaceAll('.', '-')
  const metrics: CardMetric[] = []
  const limitations: string[] = []
  const glicko = model.id === 'cricket-0.3.0-draft' || model.id === 'chess-0.4.0-draft'
  if (glicko) {
    metrics.push(glickoHeldOutMetric(sport))
    if (sport === 'cricket') {
      limitations.push(
        'Glicko-2 uses career ratings from 2002, not the 12-month window of the retired Elo champion.',
        'Home advantage is one offset fit on training matches only. December 2026 live matches barely moved on this model.',
        'The model is team against team. It is not a model of players. A drawn Test, a tie or a no-result is not scored by this version.',
      )
    } else {
      limitations.push(
        'Chess Glicko-2 still predicts a draw for almost every game. On the December 2026 held-out set it picked Draw on 748 of 753 games.',
        'The held-out gain is calibration and sharper winner probabilities, not a new ability to name decisive games.',
        'The sample is elite broadcast games. It is not a random sample of chess. Rapid, blitz and Chess960 are left out.',
      )
    }
  } else if (sport === 'cricket') {
    metrics.push(heldOut020('cricket'), walkForward020('cricket'), coinFlip020('cricket'), ...formatSlices020('cricket'), longCricket020())
    const gain = heldOutGain030('cricket')
    metrics.push(heldOut030('cricket', 'v030'))
    limitations.push(
      `The 0.3.0-draft study was not adopted. Its held-out log-loss gain over 0.2.0-draft was ${gain}. A negative gain means the newer study scored worse. The rule requires a gain of at least 0.01.`,
      'The model is team against team. It is not a model of players. A drawn Test, a tie or a no-result is not scored by this version.',
    )
    metrics.push(...calibrationMetrics('cricket'))
    limitations.push(calibrationLimitation('cricket'))
  } else {
    metrics.push(heldOut030('chess', 'v030'), walkForward030('chess'), coinFlip030('chess'))
    const rerun = chessDatesRerun()
    metrics.push(rerun.heldOut, rerun.allGames)
    limitations.push(
      'The champion’s stored held-out score is the October 2026 comparison, before each game was given its own date. The December 2026 re-run on corrected dates is in the table and was not promoted.',
      'The sample is elite broadcast games. It is not a random sample of chess. Rapid, blitz and Chess960 are left out.',
    )
    metrics.push(...calibrationMetrics('chess'))
    limitations.push(calibrationLimitation('chess'))
  }
  const locked = lockedTrackScore(model.id)
  metrics.push(
    locked ??
      notMeasured(
        'Scored locked forecasts on the public track',
        'The track has no scored locked forecast for this champion yet.',
      ),
  )
  const name = sport === 'cricket' ? 'Cricket forecast' : 'Chess forecast'
  return {
    slug,
    kind: 'site-forecast',
    name,
    version: model.version,
    sport,
    role: model.role,
    publicOnSite: true,
    methodologyHref: sport === 'cricket' ? `/methodology/${methodVersionSlug('cricket')}` : '/methodology/forecasting',
    related: [
      {
        href: `/methodology/model-cards/${methodVersionSlug(sport)}`,
        label: `${categoryCopy[sport].name} Form ${METHOD_VERSION}`,
      },
      { href: '/methodology/backtests', label: 'Technical backtest write-up' },
    ],
    intendedUse: [
      sport === 'cricket'
        ? 'A probability that each side wins, written down before the start. A draw is not an outcome of this model.'
        : 'A probability of a White win, a draw, or a Black win, written down before the start.',
      'A demonstration of how the rating becomes a probability, and of how that probability is scored afterwards.',
    ],
    outOfScope: [
      GAMBLING_LIMIT,
      'It does not use team news, the weather, or a price from anyone else. It does not name a winner.',
    ],
    inputs: glicko
      ? sport === 'cricket'
        ? [
            'Results dated before the match. Glicko-2 keeps a career rating, rating deviation and volatility from 2002.',
            'A home offset fit on training matches only. A neutral or unknown venue adds 0.',
            'Same-day results stay out. Draws, ties and no-results are not scored.',
          ]
        : [
            'Classical games dated before the start. Glicko-2 keeps a career rating, rating deviation and volatility.',
            'A White first-move offset and a Davidson draw curve, both fit on training games only.',
            'No FIDE rating is an input. Rapid, blitz and other time controls are left out.',
          ]
      : [
          'Results dated before the match, inside the rolling window.',
          `Elo point rating and Glicko-2 deviation. ${forecastWindow(model)}`,
          sport === 'chess'
            ? 'A fitted White first-move offset and a Davidson draw term that can rise with the rating. Both are fit on earlier games only.'
            : 'One shared team rating. Draft format weights are Test 1, ODI 0.75, T20 0.55. There is no home term and no draw.',
        ],
    dataSources: sport === 'cricket' ? cricketSources() : chessSources(false),
    window: glicko
      ? `The live champion was stored on ${model.promotedAt ?? 'an undated run'}. Career Glicko-2 ratings. ${model.notes}`
      : `The live champion was stored on ${model.promotedAt ?? 'an undated run'}. ${forecastWindow(model)} ${model.notes}`,
    metrics,
    limitations,
    fairness: sport === 'cricket' ? cricketFairness() : chessFairness(),
    versioning: [
      `Live role: ${model.role}. Version ${model.version}. Id ${model.id}.`,
      glicko
        ? sport === 'chess'
          ? 'Chess forecasts moved from 0.3.0-draft to Glicko-2 0.4.0-draft on 1 Jan 2027. Earlier locked games keep the model that wrote them.'
          : 'Cricket forecasts moved from 0.2.0-draft to Glicko-2 0.3.0-draft on 1 Jan 2027. Earlier locked matches keep the model that wrote them.'
        : sport === 'chess'
          ? 'This Elo version is retired. Chess forecasts used 0.3.0-draft from 1 Nov 2026 until the Glicko-2 promotion. A promotion does not rewrite a locked forecast.'
          : 'This Elo version is retired. Cricket stayed on 0.2.0-draft until the Glicko-2 promotion. A promotion does not rewrite a locked forecast.',
    ],
    approval: [
      'The operator promotes a forecast version. The track stores the role and the date. No outside reviewer is named in the repository.',
      'A new version is stored only when held-out log loss falls by at least 0.01 on at least two events. The .NET service has a separate rule and is not this champion.',
    ],
  }
}

function serviceCard(): ModelCard {
  const champion = serviceChampion()
  const metrics = [
    ...serviceChampionMetrics(),
    notMeasured(
      'Real matches',
      'The service backtest uses fixtures/history.json, which is a synthetic fixture. No Cricsheet or Lichess run has been scored for this champion.',
    ),
  ]
  return {
    slug: 'baseline-glicko2',
    kind: 'service-forecast',
    name: 'Forecast service champion',
    version: champion.version,
    sport: null,
    role: champion.role,
    publicOnSite: false,
    methodologyHref: '/methodology/forecasting',
    related: [
      { href: '/methodology/model-cards/cricket-0-3-0-draft', label: 'Site cricket forecast' },
      { href: '/methodology/model-cards/chess-0-4-0-draft', label: 'Site chess forecast' },
    ],
    intendedUse: [
      'The champion the .NET forecast service seeds for chess and for cricket. Chess is win, draw and loss. Cricket is win and loss.',
      'Its only signal is the symmetric Glicko-2 expected score. Chess places a fixed draw share around that score. Form, piece colour and home advantage are ignored, on purpose.',
    ],
    outOfScope: [
      GAMBLING_LIMIT,
      'The ML.NET challenger (mlnet-sdca) is not this champion and is not served on the public snapshot. A synthetic score is not a claim about real chess or cricket.',
    ],
    inputs: [
      'Glicko-2 rating and rating deviation for each side.',
      'Chess: a fixed draw mass of 0.32 that shrinks as the rating gap grows. The draw mass is not fitted.',
      'Cricket: the expected score only, two outcomes.',
    ],
    dataSources: [
      {
        name: 'Synthetic fixture',
        licence: 'Fictional rows generated in the repository. Not Cricsheet, not Lichess, and not a public result.',
        usedFor: 'The scored backtest in services/forecast/reports/backtest.json. Names are chess-p01 and cricket-p01. publication is synthetic-fixture.',
      },
    ],
    window:
      'The backtest sorts each sport by start time, trains on a prefix of at least 48 matches, and tests the next 16. The latest training start is strictly before the earliest test start.',
    metrics,
    limitations: [
      'Every number in the synthetic rows is from that fictional fixture. Beating a made-up price file would not mean the model beats a real market, and this card does not report that comparison.',
      'The public site’s walk-forward numbers are a different sample and a different program. They are on the cricket and chess forecast cards.',
    ],
    fairness: [
      'The fixture has no gender, no country and no format. A fairness count for real players is not yet measured, because the rows are not real players.',
    ],
    versioning: [
      `Seeded name ${champion.name}, version ${champion.version}, kind ${champion.kind}, role ${champion.role}. One champion per sport. The source is ${SOURCE_COMMITS.forecastHost.file}.`,
      'A challenger replaces the champion only when it improves both Brier and log loss, by at least 0.005 and 0.01, on at least 30 shared locked forecasts. A refusal is stored and the champion stays.',
    ],
    approval: [
      'The service itself records the promotion decision, including a refusal. No person signs that row in this repository.',
      'The public snapshot serves this champion only. The challenger can be trained in the private service and is not in the public file.',
    ],
  }
}

let built: ModelCard[] | null = null

export function modelCards(): ModelCard[] {
  if (built) return built
  const scores = (Object.keys(methods) as Array<keyof typeof methods>).map((sport) => scoreCard(sport))
  const forecasts = trackForecastModels().map((model) => siteForecastCard(model))
  built = [...scores, ...forecasts, serviceCard()]
  return built
}

export function modelCard(slug: string): ModelCard | undefined {
  return modelCards().find((card) => card.slug === slug)
}

export function modelCardForMethodSlug(slug: string): ModelCard | undefined {
  return modelCards().find((card) => card.kind === 'score-method' && card.slug === slug)
}

export function modelCardPath(slug: string): string {
  return `/methodology/model-cards/${slug}`
}

export type { MetricSource }
