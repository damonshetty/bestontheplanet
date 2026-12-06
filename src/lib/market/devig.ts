/**
 * Proportional normalisation (the multiplicative method).
 * Each decimal price d becomes a raw implied probability 1/d.
 * Those raw values are divided by their sum, so the result adds to 1.
 * The overround is that sum minus 1. A fair book has overround 0 and is left unchanged.
 *
 * The caller chooses the order. A Test draw is a third price in that order.
 * The published closing file has no decimal prices and no Test draw price, so the
 * benchmark does not call this on real rows. The tests do.
 */
export type Devig = {
  /** 1/decimal, before the sum is removed. */
  raw: number[]
  /** Raw values divided by their sum. */
  probabilities: number[]
  /** Sum of raw implied probabilities, minus 1. */
  overround: number
}

export function proportionalDevig(decimalOdds: number[]): Devig {
  if (decimalOdds.length < 2) {
    throw new Error('Proportional normalisation needs at least two outcomes.')
  }
  const raw = decimalOdds.map((odds, index) => {
    if (!Number.isFinite(odds) || odds <= 1) {
      throw new Error(`Decimal odds at index ${index} must be a finite number greater than 1.`)
    }
    return 1 / odds
  })
  const sum = raw.reduce((total, value) => total + value, 0)
  return {
    raw,
    probabilities: raw.map((value) => value / sum),
    overround: sum - 1,
  }
}
