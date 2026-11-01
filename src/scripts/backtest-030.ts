import { writeFile } from 'node:fs/promises'
import path from 'node:path'

import { readBacktestDataset } from '../lib/backtests/dataset'
import { evaluateDataset, type StudyReport } from '../lib/backtests/evaluate'
import { writeCalibrationChart } from '../lib/backtests/cli'
import { method030 } from '../lib/predictions/method030'
import { methods } from '../seed/methods'

/**
 * Identical walk-forward and held-out retune for 0.2.0-draft and 0.3.0-draft.
 * Reads data/backtests only. Does not open Payload and does not edit the live track.
 */
async function main() {
  const sports = ['cricket', 'chess'] as const
  const compared: Record<string, { v020: StudyReport; v030: StudyReport; heldOutGain: number | null }> = {}
  for (const sport of sports) {
    const dataset = await readBacktestDataset(path.resolve(`data/backtests/${sport}.json`))
    const onProgress = (message: string) => console.error(message)
    console.error(`${sport}: 0.2.0-draft`)
    const v020 = await evaluateDataset(dataset, methods[sport], { onProgress })
    await writeCalibrationChart(v020, '/opt/cursor/artifacts', `calibration-${sport}-0.2.png`)
    console.error(`${sport}: 0.3.0-draft`)
    const v030 = await evaluateDataset(dataset, method030(methods[sport], sport), { onProgress })
    await writeCalibrationChart(v030, '/opt/cursor/artifacts', `calibration-${sport}-0.3.png`)
    const before = v020.retune?.defaultHeldOut.logLoss
    const after = v030.retune?.defaultHeldOut.logLoss
    compared[sport] = {
      v020,
      v030,
      heldOutGain: before == null || after == null ? null : before - after,
    }
  }
  const out = path.resolve('data/backtests/report-0.3.json')
  await writeFile(out, `${JSON.stringify(compared, null, 2)}\n`)
  console.log(`Wrote ${out}`)
  for (const sport of sports) {
    const row = compared[sport]
    console.log(
      [
        sport,
        `0.2 n=${row.v020.engine.counted} ll=${fmt(row.v020.engine.logLoss)}`,
        `0.3 n=${row.v030.engine.counted} ll=${fmt(row.v030.engine.logLoss)}`,
        `decisive=${fmt(row.v030.decisive?.logLoss ?? null)}`,
        `heldOutGain=${fmt(row.heldOutGain)}`,
        `0.3 promote=${row.v030.retune?.promotionAllowed ?? false}`,
      ].join(' '),
    )
  }
}

function fmt(value: number | null): string {
  return value == null ? 'n/a' : value.toFixed(4)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error)
  process.exit(1)
})
