import type { Access } from 'payload'

import { forecastsPublic } from '../lib/settings'

export const anyone: Access = () => true

export const authenticated: Access = ({ req }) => Boolean(req.user)

/**
 * Forecast rows stay off the public API unless BOTP_PUBLIC_FORECASTS=on.
 * A signed-in editor can still read them in the admin.
 */
export const forecastReaders: Access = ({ req }) => Boolean(req.user) || forecastsPublic()

export const verifiedResultsOnly: Access = ({ req }) => {
  if (req.user) return true
  return {
    status: {
      equals: 'verified',
    },
  }
}
