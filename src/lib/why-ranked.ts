import { confidenceFromDeviation } from './confidence'

export type WhyComponent = { label: string; normalised: number | null }

export type WhyResult = { outcome: string | null }

export type WhyInput = {
  movement: number | null
  movementLabel: string
  coverage: number
  excludedInputs: string[]
  resultCount: number
  ratingDeviation: number | null
  ratingLow: number | null
  ratingHigh: number | null
  rankLow: number | null
  rankHigh: number | null
  components: WhyComponent[]
  results: WhyResult[]
}

export type WhyCase = {
  forPoints: string[]
  againstPoints: string[]
}

const STRONG = 65
const WEAK = 40

function places(count: number): string {
  return `${count} ${count === 1 ? 'place' : 'places'}`
}

function componentLine(label: string, value: number): string {
  return `${label} is ${value.toFixed(1)} on the 0–100 scale for this pool.`
}

function confidenceLine(deviation: number, low: number | null, high: number | null, label: string): string {
  const band = low != null && high != null ? ` The 95% rating band is ${Math.round(low)}–${Math.round(high)}.` : ''
  return `Rating deviation is ${Math.round(deviation)}, so confidence is ${label}.${band}`
}

/**
 * For and against lines read only from the published score, the Glicko
 * deviation, and the verified results already on the page. It does not add
 * an opinion, and it does not treat a missing input as zero.
 */
export function whyRanked(input: WhyInput): WhyCase {
  const forPoints: string[] = []
  const againstPoints: string[] = []

  const scored = input.components
    .filter((component): component is { label: string; normalised: number } => {
      return component.normalised != null && Number.isFinite(component.normalised)
    })
    .sort((a, b) => b.normalised - a.normalised || a.label.localeCompare(b.label))

  for (const component of scored.filter((component) => component.normalised >= STRONG).slice(0, 3)) {
    forPoints.push(componentLine(component.label, component.normalised))
  }
  const weak = scored.filter((component) => component.normalised <= WEAK).slice(-3).reverse()
  for (const component of weak) {
    againstPoints.push(componentLine(component.label, component.normalised))
  }

  if (input.movementLabel === 'up' && input.movement != null && input.movement > 0) {
    forPoints.push(`Up ${places(input.movement)} since the previous snapshot.`)
  } else if (input.movementLabel === 'down' && input.movement != null && input.movement < 0) {
    againstPoints.push(`Down ${places(Math.abs(input.movement))} since the previous snapshot.`)
  }

  const wins = input.results.filter((result) => result.outcome === 'win').length
  const losses = input.results.filter((result) => result.outcome === 'loss').length
  if (wins + losses >= 2 && wins !== losses) {
    const line = `${wins} ${wins === 1 ? 'win' : 'wins'} and ${losses} ${losses === 1 ? 'loss' : 'losses'} in the verified results on this page.`
    if (wins > losses) forPoints.push(line)
    else againstPoints.push(line)
  }

  if (input.coverage < 0.999) {
    const names = input.excludedInputs.map((name) => name.trim()).filter(Boolean)
    const which = names.length > 0 ? `: ${names.join(', ')}` : ''
    againstPoints.push(`Some inputs were left out${which}. The other weights were rescaled. Nothing was stored as zero.`)
  }

  if (input.resultCount > 0 && input.resultCount < 4) {
    againstPoints.push(
      `Only ${input.resultCount} verified ${input.resultCount === 1 ? 'result is' : 'results are'} listed, so the score rests on a short record.`,
    )
  }

  const confidence = confidenceFromDeviation(input.ratingDeviation)
  if (confidence?.level === 'high') forPoints.push(confidenceLine(confidence.deviation, input.ratingLow, input.ratingHigh, 'high'))
  if (confidence?.level === 'low') againstPoints.push(confidenceLine(confidence.deviation, input.ratingLow, input.ratingHigh, 'low'))

  if (input.rankLow != null && input.rankHigh != null && input.rankLow !== input.rankHigh) {
    againstPoints.push(`The draft rank range is ${input.rankLow}–${input.rankHigh}, so neighbouring places overlap.`)
  }

  if (forPoints.length === 0) forPoints.push('No listed input is clearly strong against the rest of this pool.')
  if (againstPoints.length === 0) againstPoints.push('No listed input is clearly weak against the rest of this pool.')

  return { forPoints, againstPoints }
}
