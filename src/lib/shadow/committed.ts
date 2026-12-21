import ledgerJson from '../../../data/live/shadow-leaderboard.json'

import type { ShadowLedger } from './ledger'

/** The committed shadow ledger, written by the nightly refresh. */
export const SHADOW_LEDGER = ledgerJson as unknown as ShadowLedger
