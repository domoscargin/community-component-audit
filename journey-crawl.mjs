#!/usr/bin/env node
/**
 * Walk through public service journeys in a browser and record which audit
 * components appear on each page.
 *
 * Read the "Journey crawler" section of the README before running this against
 * a live service. By default nothing is submitted: targets run in `observe`
 * mode unless they opt in to more and the run passes --allow-submit.
 */
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { parseStatement } from './lib/journey/accessibility.mjs'
import { buildDetectionIndex, detectComponents, discoverSignals } from './lib/journey/detect.mjs'
import { crawlTarget, stopFileExists } from './lib/journey/crawl.mjs'
import {
  HARD_LIMITS,
  Throttle,
  isLoopback,
  targetsFromUrls,
  validateTarget
} from './lib/journey/safety.mjs'

const AGENT = 'community-component-audit-journey'

const { values: args } = parseArgs({
  options: {
    targets: { type: 'string', default: 'journey-targets.json' },
    urls: { type: 'string' },
    skip: { type: 'string', default: '0' },
    take: { type: 'string' },
    clusters: { type: 'string', default: 'output/clusters.json' },
    out: { type: 'string', default: 'output/journeys' },
    cache: { type: 'string', default: '.cache/journeys' },
    only: { type: 'string' },
    plan: { type: 'boolean', default: false },
    'allow-submit': { type: 'boolean', default: false },
    'max-total-pages': { type: 'string', default: '150' },
    'max-total-submissions': { type: 'string', default: '25' },
    axe: { type: 'boolean', default: false },
    screenshots: { type: 'boolean', default: true },
    html: { type: 'boolean', default: true },
    redetect: { type: 'boolean', default: false },
    headed: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false }
  }
})

if (args.help) {
  console.log(`Usage: node journey-crawl.mjs [options]

Record which components appear along service journeys. Safe by default:
every target runs in "observe" mode (GET requests only, nothing submitted)
unless it opts in to "empty" or "journey" mode AND you pass --allow-submit.

  --targets=FILE             Targets file (default: journey-targets.json)
  --urls=FILE                Plain list of URLs, one per line. Always observe-only
                             (GET requests, 3 pages each); replaces --targets
  --skip=N --take=N          With --urls, run a slice of the list
  --clusters=FILE            Audit clusters (default: output/clusters.json)
  --out=DIR                  Results (default: output/journeys)
  --cache=DIR                Logs, screenshots, stuck-page snapshots (default: .cache/journeys)
  --only=ID,ID               Only run these targets
  --plan                     Validate targets and print what would happen; no browser, no network
  --allow-submit             Permit targets in "empty" or "journey" mode to submit forms
  --max-total-pages=N        Page cap across the whole run (default: 150)
  --max-total-submissions=N  Submission cap across the whole run (default: 25)
  --axe                      Run axe-core on every page
  --no-screenshots           Do not save a full-page screenshot of every page
                             (saved to <out>/screenshots/<id>/NN.png by default)
  --no-html                  Do not save the rendered HTML of every page
                             (saved to <out>/pages/<id>/NN.html by default)
  --redetect                 Re-run component detection and accessibility statement parsing
                             on the saved HTML in --out. No browser, no network requests
  --headed                   Show the browser

Environment:
  JOURNEY_CONTACT   Email or URL put in the User-Agent so service teams can
                    contact you. Required for anything other than localhost.

Emergency stop: create the file <cache>/STOP and the run ends after the
current page.`)
  process.exit(0)
}

const cacheDir = resolve(args.cache)
const outDir = resolve(args.out)

if (args.redetect) {
  await redetect()
  await writeIndex()
  process.exit(0)
}

let rawTargets
if (args.urls) {
  try {
    rawTargets = targetsFromUrls(await readFile(resolve(args.urls), 'utf8'))
  } catch (error) {
    console.error(`Could not read ${args.urls}: ${error.message}`)
    process.exit(1)
  }
  const skip = Number(args.skip)
  const take = args.take === undefined ? Infinity : Number(args.take)
  rawTargets = rawTargets.slice(skip, skip + take)
} else {
  try {
    rawTargets = JSON.parse(await readFile(resolve(args.targets), 'utf8'))
  } catch (error) {
    console.error(`Could not read ${args.targets}: ${error.message}`)
    console.error('Copy journey-targets.example.json to journey-targets.json and edit it.')
    process.exit(1)
  }
}
if (!Array.isArray(rawTargets)) {
  console.error('The targets file must contain a JSON array.')
  process.exit(1)
}

const only = args.only ? new Set(args.only.split(',')) : undefined
const targets = []
for (const raw of rawTargets) {
  if (only && !only.has(raw?.id)) continue
  try {
    targets.push(validateTarget(raw, { allowSubmit: args['allow-submit'] }))
  } catch (error) {
    console.error(`SKIPPED  ${error.message}`)
  }
}

const seen = new Set()
for (const target of targets) {
  if (seen.has(target.id)) {
    console.error(`Duplicate target id "${target.id}"`)
    process.exit(1)
  }
  seen.add(target.id)
}

if (!targets.length) {
  console.error('No valid targets to run.')
  process.exit(1)
}

const maxTotalPages = Math.min(Number(args['max-total-pages']), 500)
const maxTotalSubmissions = Math.min(Number(args['max-total-submissions']), 100)
if (!Number.isFinite(maxTotalPages) || !Number.isFinite(maxTotalSubmissions)) {
  console.error('--max-total-pages and --max-total-submissions must be numbers')
  process.exit(1)
}

console.log(`${args.plan ? 'PLAN' : 'RUN'}: ${targets.length} target(s)`)
for (const target of targets) {
  console.log(
    `  ${target.id.padEnd(28)} ${target.mode.padEnd(8)} ` +
      `pages<=${target.maxPages} submissions<=${target.maxSubmissions} ` +
      `delay>=${target.delayMs}ms hosts=${target.allowedHosts.join(',')} scope=${target.scope}`
  )
}
console.log(
  `  hard limits: pages ${HARD_LIMITS.maxPages}, submissions ${HARD_LIMITS.maxSubmissions} per service; ` +
    `run caps ${maxTotalPages} pages / ${maxTotalSubmissions} submissions`
)
if (args.plan) process.exit(0)

const contact = process.env.JOURNEY_CONTACT?.trim()
if (!contact && !targets.every((t) => isLoopback(t.startUrl))) {
  console.error(
    'Set JOURNEY_CONTACT to an email address or URL, so service teams can identify and contact you.'
  )
  process.exit(1)
}
const userAgent = `${AGENT}/1.0 (+${contact ?? 'localhost'}; automated accessibility and component audit)`

const clusters = JSON.parse(await readFile(resolve(args.clusters), 'utf8'))
const index = buildDetectionIndex(clusters)

const { chromium } = await import('playwright')

await mkdir(outDir, { recursive: true })
await mkdir(cacheDir, { recursive: true })

let stopRequested = false
process.on('SIGINT', () => {
  console.error('\nInterrupt received; finishing the current page then stopping.')
  stopRequested = true
})
const shouldStop = () => stopRequested || stopFileExists(cacheDir)

// One throttle for the whole run so hosts are never hit in parallel
const throttle = new Throttle(0)
const totals = {
  pages: 0,
  submissions: 0,
  maxPages: maxTotalPages,
  maxSubmissions: maxTotalSubmissions
}

const browser = await chromium.launch({ headless: !args.headed })
try {
  for (const target of targets) {
    if (shouldStop()) {
      console.error('Stopping before the next target.')
      break
    }
    console.log(`\n${target.id} (${target.mode})`)
    throttle.delayMs = target.delayMs
    const result = await crawlTarget({
      browser,
      target,
      index,
      userAgent,
      throttle,
      totals,
      cacheDir,
      shouldStop,
      options: {
        axe: args.axe,
        screenshotDir: args.screenshots ? join(outDir, 'screenshots') : undefined,
        htmlDir: args.html ? join(outDir, 'pages') : undefined
      }
    })
    await writeFile(join(outDir, `${target.id}.json`), `${JSON.stringify(result, null, 2)}\n`)
    const components = new Set(result.pages.flatMap((p) => p.components.map((c) => c.key)))
    console.log(
      `  ${result.pages.length} page(s), ${components.size} component(s), ` +
        `stopped: ${result.stopReason}${result.needsReview ? '  [needs review]' : ''}`
    )
  }
} finally {
  await browser.close()
}

await writeIndex()
console.log(`\nWrote ${outDir}`)
console.log(`Requests and stuck-page snapshots are in ${cacheDir}`)

/** Re-run detection over saved HTML, so new probes apply without revisiting services. */
async function redetect() {
  const index = buildDetectionIndex(JSON.parse(await readFile(resolve(args.clusters), 'utf8')))
  const files = (await readdir(outDir)).filter((f) => f.endsWith('.json') && f !== 'index.json')
  let pages = 0
  let missing = 0

  for (const file of files) {
    const journey = JSON.parse(await readFile(join(outDir, file), 'utf8'))
    for (const page of journey.pages ?? []) {
      let html
      try {
        html = page.html ? await readFile(join(outDir, page.html), 'utf8') : undefined
      } catch {
        // Saved HTML was deleted
      }
      if (!html) {
        missing += 1
        continue
      }
      const detected = detectComponents(html, index)
      page.components = detected.components
      page.unmatched = detected.unmatched
      page.discovery = discoverSignals(html)
      const statement = journey.accessibilityStatement
      if (page.kind === 'accessibility-statement' && statement?.page === page.n) {
        journey.accessibilityStatement = { url: statement.url, page: statement.page, ...parseStatement(html) }
      }
      pages += 1
    }
    await writeFile(join(outDir, file), `${JSON.stringify(journey, null, 2)}\n`)
  }
  console.log(
    `Re-ran detection on ${pages} saved page(s) in ${files.length} service(s); ` +
      `${missing} had no saved HTML. No requests were made.`
  )
}

/** Aggregate every saved journey into index.json, so results accumulate across runs. */
async function writeIndex() {
  const byComponent = {}
  const statements = {}
  const rank = ['class', 'name', 'probe', 'partial']
  const files = (await readdir(outDir)).filter((f) => f.endsWith('.json') && f !== 'index.json')

  for (const file of files) {
    const journey = JSON.parse(await readFile(join(outDir, file), 'utf8'))
    if (journey.accessibilityStatement) statements[journey.id] = journey.accessibilityStatement
    for (const page of journey.pages ?? []) {
      // Statement pages describe the service, not a step in its journey
      if (page.kind === 'accessibility-statement') continue
      for (const component of page.components) {
        const entry = (byComponent[component.key] ??= {
          name: component.name,
          status: component.status,
          services: {}
        })
        const service = (entry.services[journey.id] ??= { pages: [], classes: [], probes: [] })
        service.pages.push(page.n)
        service.classes = [...new Set([...service.classes, ...component.classes])].sort()
        service.probes = [...new Set([...service.probes, ...(component.probes ?? [])])].sort()
        // Keep the strongest evidence: class, then name, then probe, then partial
        const best = component.confidence ?? 'class'
        if (!service.confidence || rank.indexOf(best) < rank.indexOf(service.confidence)) {
          service.confidence = best
        }
      }
    }
  }
  const sorted = Object.fromEntries(
    Object.entries(byComponent).sort(([a], [b]) => a.localeCompare(b))
  )

  // Which WCAG criteria services admit to failing, and what their statements say overall
  const criteria = {}
  const compliance = {}
  for (const statement of Object.values(statements)) {
    if (statement.skipped) continue
    const level = statement.compliance ?? 'unstated'
    compliance[level] = (compliance[level] ?? 0) + 1
    for (const criterion of statement.criteria ?? []) {
      criteria[criterion] = (criteria[criterion] ?? 0) + 1
    }
  }
  const accessibility = {
    statements: Object.keys(statements).length,
    skipped: Object.values(statements).filter((s) => s.skipped).length,
    compliance,
    criteriaMentioned: Object.fromEntries(Object.entries(criteria).sort((a, b) => b[1] - a[1]))
  }
  await writeFile(
    join(outDir, 'index.json'),
    `${JSON.stringify({ generatedAt: new Date().toISOString(), components: sorted, accessibility }, null, 2)}\n`
  )
}
