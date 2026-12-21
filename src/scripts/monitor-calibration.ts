import { writeCalibrationFile } from '../lib/monitoring/alert'

/**
 * Writes src/lib/monitoring/calibration.json from the locked track and the
 * published backtests. `--dry-run` also prints the issue body and does not
 * call GitHub. The file is still written, so a review can diff it.
 */
const report = writeCalibrationFile(process.cwd())
if (process.argv.includes('--dry-run')) {
  console.log(JSON.stringify({ dryRun: true, alert: report.alert, title: report.issue.title }))
  console.log(report.issue.body)
} else {
  console.log(JSON.stringify({ wrote: 'src/lib/monitoring/calibration.json', alert: report.alert, resolved: report.resolved.counted }))
}
