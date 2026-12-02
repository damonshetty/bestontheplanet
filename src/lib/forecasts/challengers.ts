import report from './challenger-public.json'
import type { ChallengerPublic } from '../challengers/types'

/** Baked challenger snapshot. Regenerate with `npm run challengers`. */
export const CHALLENGERS = report as ChallengerPublic
