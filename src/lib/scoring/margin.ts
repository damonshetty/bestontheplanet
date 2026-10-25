import type { MarginConfig } from './types'

/**
 * Margin-of-victory multiplier.
 * A missing or non-positive margin returns 1, so an unknown margin is not
 * treated as a narrow win and is not treated as zero evidence.
 * multiplier = min(cap, 1 + α ln(1 + margin)).
 */
export function marginMultiplier(margin: number | null | undefined, config: MarginConfig | undefined): number {
  if (!config?.enabled) return 1
  if (margin == null || !Number.isFinite(margin) || margin <= 0) return 1
  const raw = 1 + config.alpha * Math.log(1 + margin)
  if (!Number.isFinite(raw)) return 1
  return Math.min(config.cap, Math.max(1, raw))
}
