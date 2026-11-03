import path from 'node:path'

import { readTrack } from '../lib/live/store'

const TRACK = path.resolve('data/live/track.json')

async function main() {
  const track = await readTrack(TRACK, new Date().toISOString())
  const predictions = track.predictions.map((prediction) => {
    const fixture = track.fixtures.find((row) => row.id === prediction.fixtureId)
    const evaluation = track.evaluations.find((row) => row.predictionId === prediction.id)
    return {
      id: prediction.id,
      fixture: fixture?.name ?? prediction.fixtureId,
      sport: prediction.sport,
      startsAt: prediction.startsAt,
      model: prediction.modelVersion,
      lockedAt: prediction.lockedAt,
      outcomes: prediction.probabilities,
      evaluated: evaluation
        ? { actualId: evaluation.actualId, correct: evaluation.correct, brier: evaluation.brier, logLoss: evaluation.logLoss }
        : null,
    }
  })
  console.log(
    JSON.stringify(
      {
        publication: track.publication,
        publicSite: track.publicSite,
        noindex: track.noindex,
        ownerApproved: track.ownerApproved,
        fixtures: track.fixtures.length,
        predictions: predictions.length,
        evaluations: track.evaluations.length,
        models: track.models.map((model) => ({ sport: model.sport, version: model.versionLabel, role: model.role })),
        scoreboard: track.scoreboard.map((row) => ({
          sport: row.sport,
          version: row.versionLabel,
          role: row.role,
          n: row.n,
          accuracy: row.accuracy,
          brier: row.brier,
          logLoss: row.logLoss,
        })),
        locked: predictions,
      },
      null,
      2,
    ),
  )
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
