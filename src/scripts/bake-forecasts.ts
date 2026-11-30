import { writeFileSync } from 'node:fs'
import path from 'node:path'

import { bakeForecastSnapshot } from '../lib/forecasts/bake'

const out = path.resolve('src/lib/forecasts/public-data.json')
writeFileSync(out, `${JSON.stringify(bakeForecastSnapshot(), null, 2)}\n`)
console.log(`wrote ${path.relative(process.cwd(), out)}`)
