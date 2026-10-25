import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { methods } from '../../seed/methods'
import { calibrationSvg } from './chart'
import { readBacktestDataset } from './dataset'
import { evaluateDataset, type StudyReport } from './evaluate'

const CONFIG = {
  cricket: methods.cricket,
  chess: methods.chess,
} as const

export async function runDatasetCli(
  file: string,
  options: { retune: boolean; chart: boolean; backtest?: boolean },
): Promise<StudyReport> {
  const dataset = await readBacktestDataset(file)
  const config = CONFIG[dataset.sport]
  const report = evaluateDataset(dataset, config, {
    retune: options.retune,
    onProgress: (message) => console.error(message),
  })
  if (options.backtest !== false) {
    console.log(JSON.stringify(report, null, 2))
  } else if (report.retune) {
    console.log(JSON.stringify(report.retune, null, 2))
  }
  if (options.chart) await writeCalibrationChart(report)
  return report
}

export async function writeCalibrationChart(
  report: StudyReport,
  directory = '/opt/cursor/artifacts',
  fileName?: string,
): Promise<string> {
  const svg = calibrationSvg({
    sport: report.sport,
    buckets: report.calibration,
    counted: report.engine.counted,
    logLoss: report.engine.logLoss,
    version: report.methodology,
  })
  await mkdir(directory, { recursive: true })
  const file = path.join(directory, fileName ?? `calibration-${report.sport}.png`)
  const png = await sharp(Buffer.from(svg)).png().toBuffer()
  await writeFile(file, png)
  console.error(`Wrote ${file}`)
  return file
}
