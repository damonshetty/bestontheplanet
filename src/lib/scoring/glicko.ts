/**
 * Glicko-2 rating deviation (Mark Glickman).
 *
 * The published point rating stays on the Elo update so the K factor remains a
 * parameter the backtest can tune. This module owns σ and RD. Forecasts shrink
 * a rating gap with `uncertaintyShrink` so a long layoff pulls a probability
 * toward even rather than leaving a stale rating fully confident.
 *
 * The one-period update matches Glickman's worked example (τ = 0.5).
 */

const SCALE = 173.7178

export type GlickoPlayer = {
  rating: number
  rd: number
  sigma: number
}

export type GlickoGame = {
  rating: number
  rd: number
  /** 1 win, 0.5 draw, 0 loss, from this player's side. */
  score: number
  /** Information weight. 1 is one ordinary game. Margin and sport adapters scale it. */
  weight?: number
}

function gPhi(phi: number): number {
  return 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI))
}

/** Maps a rating deviation in Elo points to the Glicko shrink factor in (0, 1]. */
export function uncertaintyShrink(rd: number): number {
  if (!Number.isFinite(rd) || rd <= 0) return 1
  return gPhi(rd / SCALE)
}

/**
 * Empty rating periods. φ ← sqrt(φ² + n σ²). The mean and σ stay put.
 * Used between a player's last game and the `asOf` date.
 */
export function inflateDeviation(player: GlickoPlayer, periods: number, maxRd: number): GlickoPlayer {
  if (!Number.isFinite(periods) || periods <= 0) return player
  const phi = player.rd / SCALE
  const next = Math.sqrt(phi * phi + periods * player.sigma * player.sigma) * SCALE
  return { ...player, rd: Math.min(maxRd, next) }
}

/**
 * One Glicko-2 rating period. `games` are the results inside that period.
 * Weights scale each game's contribution to v and to the step, so a blowout
 * can count as more than one observation and a bullet game as less.
 */
export function updateGlickoPeriod(
  player: GlickoPlayer,
  games: GlickoGame[],
  tau: number,
  bounds?: { minRd?: number; maxRd?: number },
): GlickoPlayer {
  const weighted = games.filter((game) => (game.weight ?? 1) > 0 && Number.isFinite(game.score))
  if (weighted.length === 0 || tau <= 0) return player

  const mu = (player.rating - 1500) / SCALE
  const phi = player.rd / SCALE
  const sigma = player.sigma
  let vInv = 0
  let stepSum = 0
  for (const game of weighted) {
    const oppMu = (game.rating - 1500) / SCALE
    const oppPhi = game.rd / SCALE
    const weight = game.weight ?? 1
    const gj = gPhi(oppPhi)
    const expected = 1 / (1 + Math.exp(-gj * (mu - oppMu)))
    vInv += weight * gj * gj * expected * (1 - expected)
    stepSum += weight * gj * (game.score - expected)
  }
  if (vInv <= 0) return player
  const v = 1 / vInv
  const delta = v * stepSum
  const sigmaPrime = nextVolatility(phi, v, delta, sigma, tau)
  const phiStar = Math.sqrt(phi * phi + sigmaPrime * sigmaPrime)
  const phiPrime = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v)
  const muPrime = mu + phiPrime * phiPrime * stepSum
  const minRd = bounds?.minRd ?? 0
  const maxRd = bounds?.maxRd ?? Number.POSITIVE_INFINITY
  const rd = Math.min(maxRd, Math.max(minRd, phiPrime * SCALE))
  return {
    rating: muPrime * SCALE + 1500,
    rd,
    sigma: sigmaPrime,
  }
}

function nextVolatility(phi: number, v: number, delta: number, sigma: number, tau: number): number {
  const a = Math.log(sigma * sigma)
  const tau2 = tau * tau
  const f = (x: number) => {
    const expX = Math.exp(x)
    const phi2 = phi * phi
    const numerator = expX * (delta * delta - phi2 - v - expX)
    const denominator = 2 * (phi2 + v + expX) ** 2
    return numerator / denominator - (x - a) / tau2
  }

  let A = a
  let B: number
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v)
  } else {
    let k = 1
    while (f(a - k * tau) < 0 && k < 80) k += 1
    B = a - k * tau
  }

  let fA = f(A)
  let fB = f(B)
  for (let guard = 0; guard < 80 && Math.abs(B - A) > 1e-6; guard += 1) {
    if (fB === fA) break
    const C = A + ((A - B) * fA) / (fB - fA)
    if (!Number.isFinite(C)) break
    const fC = f(C)
    if (fC * fB <= 0) {
      A = B
      fA = fB
    } else {
      fA /= 2
    }
    B = C
    fB = fC
  }
  return Math.exp(A / 2)
}
