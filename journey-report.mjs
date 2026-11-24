#!/usr/bin/env node
/**
 * Build a human-readable markdown report from saved journey results.
 * Reads local files only: no browser and no network.
 */
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { buildJourneyReport } from './lib/journey/report.mjs'

const { values: args } = parseArgs({
  options: {
    dir: { type: 'string', default: 'output/journeys' },
    clusters: { type: 'string', default: 'output/clusters.json' },
    out: { type: 'string' },
    help: { type: 'boolean', short: 'h', default: false }
  }
})

if (args.help) {
  console.log(`Usage: node journey-report.mjs [options]

Build a markdown report from the results written by journey-crawl.mjs.

  --dir=DIR        Journey results (default: output/journeys)
  --clusters=FILE  Audit clusters, used to ignore probes for unknown clusters
                   (default: output/clusters.json)
  --out=FILE       Report file (default: <dir>/report.md)
`)
  process.exit(0)
}

const dir = resolve(args.dir)
const files = (await readdir(dir)).filter((f) => f.endsWith('.json') && f !== 'index.json')
if (!files.length) {
  console.error(`No journey results in ${dir}. Run npm run journey first.`)
  process.exit(1)
}

const journeys = await Promise.all(
  files.map(async (file) => JSON.parse(await readFile(join(dir, file), 'utf8')))
)
let clusters
try {
  clusters = JSON.parse(await readFile(resolve(args.clusters), 'utf8'))
} catch {
  // The report still works without it
}

const out = resolve(args.out ?? join(dir, 'report.md'))
await writeFile(out, buildJourneyReport(journeys, { clusters }))
console.log(`Wrote ${out}`)
