import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

const root = process.argv[2] || '.lighthouseci'

function walk(dir, found = []) {
  if (!statSafe(dir)) return found
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, found)
    else if (name.endsWith('.report.json')) found.push(full)
  }
  return found
}

function statSafe(dir) {
  try {
    return statSync(dir).isDirectory()
  } catch {
    return false
  }
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid]
}

const files = walk(root)
if (files.length === 0) {
  console.log(`No Lighthouse reports in ${root}.`)
  process.exit(0)
}

const byUrl = new Map()
for (const file of files) {
  const report = JSON.parse(readFileSync(file, 'utf8'))
  const url = report.requestedUrl || report.finalUrl || file
  const score = report.categories?.performance?.score
  if (typeof score !== 'number') continue
  const scores = byUrl.get(url) ?? []
  scores.push(score)
  byUrl.set(url, scores)
}

console.log(`Lighthouse performance medians (${files.length} reports):`)
for (const [url, scores] of [...byUrl.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const mid = median(scores)
  console.log(`${url} samples ${scores.map((score) => score.toFixed(2)).join(', ')} median ${mid.toFixed(2)}`)
}
