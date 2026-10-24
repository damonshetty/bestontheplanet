import type { Access } from 'payload'

export const anyone: Access = () => true

export const authenticated: Access = ({ req }) => Boolean(req.user)

export const verifiedResultsOnly: Access = ({ req }) => {
  if (req.user) return true
  return {
    status: {
      equals: 'verified',
    },
  }
}
