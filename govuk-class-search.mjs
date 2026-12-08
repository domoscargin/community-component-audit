#!/usr/bin/env node
/**
 * Search GitHub for usage of every GOV.UK Frontend CSS class.
 *
 * Class names are extracted from the compiled govuk-frontend stylesheet,
 * then each class gets two GitHub code searches:
 *
 * - `all`: every indexed file, including vendored compiled assets
 * - `markup`: excludes stylesheets, JavaScript and node_modules, leaving
 *   templates, views and other genuine usage
 *
 * Hit counts (`total_count`) are exact. Markup results are also paginated
 * to find which repos — and therefore which orgs — use each class. Repos on
 * the xgov-opensource-repo-scraper list are tagged. GitHub caps code search
 * at 1000 results per query, so classes over the cap are sharded by
 * language; anything still over the cap is flagged as truncated.
 *
 * Code search allows 10 requests a minute, so a full run takes hours.
 * Everything is cached (30 days) and progress is saved after each class,
 * so interrupted runs resume cheaply.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { createClient } from './lib/github.mjs'
import {
  SHARD_LANGUAGES,
  extractClasses,
  invertUsage,
  searchQueries
} from './lib/govuk-classes.mjs'
import { isPrototypeRepo } from './lib/classusage.mjs'
import { REPO_SCRAPER, parseScrapedRepos } from './lib/govlist.mjs'

const PER_PAGE = 100
const SEARCH_RESULT_CAP = 1000 // GitHub never returns more than this per query

/**
 * Components in packages/govuk-frontend/src/govuk/components, mapped to
 * their root class. Code search tokenises on punctuation, so each root
 * class's count includes its BEM elements and modifiers.
 */
const COMPONENTS = [
  'accordion', 'back-link', 'breadcrumbs', 'button', 'character-count',
  'checkboxes', 'cookie-banner', 'date-input', 'details', 'error-message',
  'error-summary', 'exit-this-page', 'feedback', 'fieldset', 'file-upload',
  'footer', 'generic-header', 'header', 'hint', 'input', 'inset-text',
  'label', 'language-navigation', 'notification-banner', 'pagination',
  'panel', 'password-input', 'phase-banner', 'radios', 'select',
  'service-navigation', 'skip-link', 'summary-list', 'table', 'tabs', 'tag',
  'task-list', 'textarea', 'warning-text'
].map((name) => `govuk-${name}`)

const EXAMPLE_REPOS = 10

const { values: args } = parseArgs({
  options: {
    version: { type: 'string' },
    css: { type: 'string' },
    classes: { type: 'string' },
    limit: { type: 'string' },
    'count-only': { type: 'boolean', default: false },
    'max-pages': { type: 'string', default: '10' },
    'no-shard': { type: 'boolean', default: false },
    out: { type: 'string', default: 'output' },
    cache: { type: 'string', default: '.cache' },
    refresh: { type: 'boolean', default: false },
    'max-age': { type: 'string', default: String(24 * 30) },
    help: { type: 'boolean', short: 'h', default: false }
  }
})

if (args.help) {
  console.log(`Usage: node govuk-class-search.mjs [options]

Search GitHub for usage of every GOV.UK Frontend CSS class.

  --version=X.Y.Z    govuk-frontend version (default: latest on npm)
  --css=FILE         Extract classes from a local stylesheet instead
  --classes=a,b,c    Only search these classes
  --limit=N          Only search the first N classes (for testing)
  --count-only       Only count hits; skip repo/org enumeration (~1.5h)
  --max-pages=N      Max 100-result pages per query (default: 10, the
                     GitHub cap; lower values are faster but sample less)
  --no-shard         Don't shard over-cap queries by language
  --out=DIR          Output directory (default: output)
  --cache=DIR        GitHub response cache (default: .cache)
  --refresh          Ignore cached responses
  --max-age=HOURS    Cache lifetime in hours (default: 720, 30 days)

Output: govuk-classes.json, govuk-class-search.json, govuk-class-search.md
`)
  process.exit(0)
}

const outDir = resolve(args.out)
const maxPages = Math.min(Number(args['max-pages']), 10)
if (!Number.isInteger(maxPages) || maxPages < 1) {
  throw new RangeError('--max-pages must be a positive integer (max 10)')
}

const github = createClient({
  cacheDir: resolve(args.cache),
  refresh: args.refresh,
  maxAgeHours: Number(args['max-age'])
})

// 1. Extract the class list
let version = args.version
let cssUrl = args.css ?? null
if (args.css) {
  version ??= 'local'
} else {
  if (!version) {
    const pkg = JSON.parse(
      await github.page('https://registry.npmjs.org/govuk-frontend/latest')
    )
    version = pkg.version
  }
  cssUrl = `https://unpkg.com/govuk-frontend@${version}/dist/govuk/govuk-frontend.min.css`
}

const css = args.css
  ? await readFile(resolve(args.css), 'utf8')
  : await github.page(cssUrl)

let classNames = extractClasses(css)
// Some component root classes (checkboxes, radios) carry no styles of their
// own so never appear as bare selectors in the compiled CSS, but are real
// markup classes. Make sure every component root is searched.
const missingRoots = COMPONENTS.filter((name) => !classNames.includes(name))
if (missingRoots.length) {
  console.log(`  adding ${missingRoots.length} component roots not in the CSS: ${missingRoots.join(', ')}`)
  classNames = [...classNames, ...missingRoots].sort()
}
console.log(`Extracted ${classNames.length} classes from govuk-frontend ${version} (${cssUrl})`)

await mkdir(outDir, { recursive: true })
await writeFile(
  join(outDir, 'govuk-classes.json'),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      frontendVersion: version,
      cssUrl,
      classes: classNames
    },
    null,
    1
  ) + '\n'
)

if (args.classes) {
  const wanted = new Set(args.classes.split(',').map((c) => c.trim()))
  const unknown = [...wanted].filter((c) => !classNames.includes(c))
  if (unknown.length) {
    console.warn(`  Warning: not in the ${version} stylesheet: ${unknown.join(', ')}`)
  }
  classNames = classNames.filter((c) => wanted.has(c))
}
if (args.limit) classNames = classNames.slice(0, Number(args.limit))
if (!classNames.length) throw new Error('No classes to search')

// 2. Tag repos on the xgov-opensource-repo-scraper government list
let govList = new Set()
try {
  govList = new Set(
    parseScrapedRepos(JSON.parse(await github.page(REPO_SCRAPER))).map((r) =>
      r.repo.toLowerCase()
    )
  )
  console.log(`  government repo list: ${govList.size} repos`)
} catch (error) {
  console.warn(`  Warning: could not load the government repo list (${error.message})`)
}

// 3. Search, resuming from any saved progress
const jsonPath = join(outDir, 'govuk-class-search.json')
const state = {
  frontendVersion: version,
  maxPages,
  countOnly: args['count-only'],
  complete: false,
  classes: {}
}
if (!args.refresh) {
  try {
    const saved = JSON.parse(await readFile(jsonPath, 'utf8'))
    const sameRun =
      saved.frontendVersion === version &&
      saved.maxPages === maxPages &&
      saved.countOnly === state.countOnly
    if (sameRun) {
      const failed = Object.values(saved.classes ?? {}).filter((c) => c.error).length
      // Only successful classes resume; failures are retried
      state.classes = Object.fromEntries(
        Object.entries(saved.classes ?? {}).filter(([, c]) => !c.error)
      )
      if (Object.keys(state.classes).length || failed) {
        console.log(
          `  resuming with ${Object.keys(state.classes).length} classes already done` +
            (failed ? ` (retrying ${failed} failures)` : '')
        )
      }
    } else if (saved.frontendVersion === version) {
      console.warn('  ignoring saved progress: --max-pages or --count-only changed')
    }
  } catch {}
}

const save = async () => {
  await writeFile(jsonPath, JSON.stringify(state, null, 1) + '\n')
}

const pending = classNames.filter((name) => !state.classes[name])
console.log(`Searching ${pending.length} classes (10 requests/minute; this can take hours)…`)

let done = 0
for (const className of pending) {
  try {
    state.classes[className] = await searchClass(className)
  } catch (error) {
    state.classes[className] = { error: error.message }
    console.warn(`  ${className}: failed (${error.message})`)
  }

  const entry = state.classes[className]
  done++
  console.log(
    `  ${done}/${pending.length} ${className} — ` +
      (entry.error
        ? 'error'
        : `${entry.markupHits} markup hits, ${entry.allHits} all-file hits` +
          (entry.repos != null ? `, ${entry.repos} repos in ${entry.orgs} orgs` : '') +
          (entry.truncated ? ' (truncated)' : ''))
  )
  await save()
}

state.complete = !Object.values(state.classes).some((c) => c.error)

// 4. Aggregate by repo and org
const searched = Object.fromEntries(
  Object.entries(state.classes).filter(([, c]) => !c.error)
)
const { byRepo, byOrg } = invertUsage(searched, {
  isGovList: (repo) => govList.has(repo.toLowerCase()),
  isPrototype: isPrototypeRepo
})

const output = {
  generatedAt: new Date().toISOString(),
  frontendVersion: version,
  maxPages,
  countOnly: state.countOnly,
  complete: state.complete,
  source: 'github-code-search',
  caveats: [
    'Hit counts are exact; repo/org lists are capped at 1000 results per query (classes flagged truncated are sampled)',
    'Quoted legacy code search tokenises on punctuation: base classes like govuk-button also match their modifiers',
    'Markup queries exclude CSS, SCSS, Less and JavaScript files, so usage in JSX/React code is not counted',
    'Only default branches of recently active repos are indexed; forks are not'
  ],
  query: searchQueries('EXAMPLE'),
  summary: {
    classes: Object.keys(searched).length,
    failed: Object.keys(state.classes).length - Object.keys(searched).length,
    repos: Object.keys(byRepo).length,
    orgs: Object.keys(byOrg).length,
    govListRepos: Object.values(byRepo).filter((r) => r.govList).length,
    truncatedClasses: Object.entries(searched)
      .filter(([, c]) => c.truncated)
      .map(([name]) => name)
      .sort()
  },
  classes: state.classes,
  byRepo,
  byOrg
}

await writeFile(jsonPath, JSON.stringify(output, null, 1) + '\n')
await writeFile(join(outDir, 'govuk-class-search.md'), markdownReport(output))

console.log(
  `\n${output.summary.classes} classes searched; ${output.summary.repos} repos in ${output.summary.orgs} orgs` +
    ` (${output.summary.govListRepos} on the government repo list); ` +
    `${output.summary.truncatedClasses.length} classes truncated at the result cap.`
)
console.log(`Written to ${jsonPath} and ${join(outDir, 'govuk-class-search.md')}`)

/**
 * Run both queries for one class and enumerate its markup results
 *
 * @param {string} className
 */
async function searchClass(className) {
  const queries = searchQueries(className)
  const allHits = (await github.codeSearch(queries.all, { perPage: 1 })).total_count

  if (args['count-only']) {
    const markupHits = (await github.codeSearch(queries.markup, { perPage: 1 }))
      .total_count
    return { allHits, markupHits }
  }

  /** @type {Map<string, { repo: string, path: string }>} */
  const items = new Map()
  const collect = (res) => {
    for (const item of res.items ?? []) {
      items.set(`${item.repository.full_name}|${item.path}`, {
        repo: item.repository.full_name,
        path: item.path
      })
    }
  }

  const first = await github.codeSearch(queries.markup, { perPage: PER_PAGE })
  const markupHits = first.total_count
  collect(first)

  const cap = maxPages * PER_PAGE
  let truncated = false
  let languages
  let truncatedShards

  if (markupHits > cap && !args['no-shard']) {
    // The base query can't reach most results; shard by language instead
    languages = {}
    truncatedShards = []
    for (const language of SHARD_LANGUAGES) {
      const res = await collectQuery(`${queries.markup} language:${language}`, collect)
      if (!res.total) continue
      languages[language] = res.total
      if (res.truncated) truncatedShards.push(language)
    }
    truncated = truncatedShards.length > 0
  } else if (markupHits > PER_PAGE) {
    const pages = Math.min(maxPages, Math.ceil(markupHits / PER_PAGE), 10)
    for (let page = 2; page <= pages; page++) {
      collect(await github.codeSearch(queries.markup, { perPage: PER_PAGE, page }))
    }
    truncated = markupHits > cap
  }

  const repoList = [...new Set([...items.values()].map((item) => item.repo))].sort()
  const orgList = [...new Set(repoList.map((repo) => repo.split('/')[0]))].sort()

  return {
    allHits,
    markupHits,
    enumeratedHits: items.size,
    truncated,
    ...(truncatedShards?.length ? { truncatedShards } : {}),
    ...(languages ? { languages } : {}),
    repos: repoList.length,
    orgs: orgList.length,
    govListRepos: repoList.filter((r) => govList.has(r.toLowerCase())).length,
    repoList,
    orgList
  }
}

/**
 * Paginate a query up to the page cap, collecting each page's items
 *
 * @returns {{ total: number, truncated: boolean }}
 */
async function collectQuery(query, collect) {
  const first = await github.codeSearch(query, { perPage: PER_PAGE })
  const total = first.total_count
  collect(first)
  const pages = Math.min(maxPages, Math.ceil(total / PER_PAGE), 10)
  for (let page = 2; page <= pages; page++) {
    collect(await github.codeSearch(query, { perPage: PER_PAGE, page }))
  }
  return { total, truncated: total > SEARCH_RESULT_CAP || total > pages * PER_PAGE }
}

/**
 * Human-readable report, split by class kind (base components, BEM
 * elements, modifiers, override utilities) with ranked org tables
 *
 * @param {object} output
 */
function markdownReport(output) {
  const all = Object.entries(output.classes)
    .filter(([, c]) => !c.error)
    .sort((a, b) => b[1].markupHits - a[1].markupHits)

  const orgRows = Object.entries(output.byOrg)
    .map(([org, entry]) => ({ org, ...entry }))
    .sort((a, b) => b.classCount - a.classCount || b.repos - a.repos)
  const govOrgs = orgRows.filter((o) => o.govListRepos > 0)

  const s = output.summary
  const lines = [
    `# GOV.UK Frontend class usage on GitHub`,
    ``,
    `**Contents:** [Classes by usage](#classes-by-usage) · [Components by usage](#components-by-usage) · [Top government orgs](#top-government-orgs) · [Caveats](#caveats)`,
    ``,
    `GitHub code search for all ${s.classes} classes in govuk-frontend ${output.frontendVersion}` +
      (s.failed ? ` (${s.failed} classes failed and are excluded)` : '') +
      `, excluding the alphagov org. Generated ${output.generatedAt.slice(0, 10)}.`,
    ``,
    `Across enumerated markup results: **${s.repos} repos** in **${s.orgs} orgs**, of which **${s.govListRepos} repos** are on the UK government repo list.`,
    ``,
    `**${s.truncatedClasses.length} classes** exceeded GitHub's 1000-result cap per query even after language sharding — their repo/org lists are samples, but their hit counts are exact.`
  ]

  lines.push(
    ``,
    `## Classes by usage`,
    ``,
    `| Class | Markup hits | All-file hits | Repos | Orgs | Gov repos | |`,
    `|---|---:|---:|---:|---:|---:|---|`
  )
  for (const [name, c] of all) {
    lines.push(
      `| \`${name}\` | ${c.markupHits.toLocaleString('en-GB')} | ${c.allHits.toLocaleString('en-GB')} | ${c.repos ?? '—'} | ${c.orgs ?? '—'} | ${c.govListRepos ?? '—'} | ${c.truncated ? '⚠️' : ''} |`
    )
  }

  const componentRows = []
  for (const name of COMPONENTS) {
    const c = output.classes[name]
    if (c && !c.error) componentRows.push([name, c])
  }
  componentRows.sort((a, b) => b[1].markupHits - a[1].markupHits)

  lines.push(
    ``,
    `## Components by usage`,
    ``,
    `Root classes for the components in govuk-frontend. A search hit means the component is used in that file — sub-classes like \`govuk-button--start\` only ever appear alongside the root, so they count the same component. Example repos are government repos; each row lists up to 10, preferring non-prototype repos not already shown for another component, so low-usage components may repeat examples or include prototypes.`,
    ``,
    `| Component | Orgs | Gov repos | Repos | Markup hits | Example repos | |`,
    `|---|---:|---:|---:|---:|---|---|`
  )
  // Government repos only. Prefer non-prototype repos not already used as an
  // example; top up short rows first by repeating non-prototypes, then with
  // prototypes, so every row lists up to EXAMPLE_REPOS.
  const usedExamples = new Set()
  for (const [name, c] of componentRows) {
    const gov = (c.repoList ?? [])
      .filter((repo) => govList.has(repo.toLowerCase()))
      .sort()
    const nonProto = gov.filter((repo) => !isPrototypeRepo(repo))
    const protos = gov.filter((repo) => isPrototypeRepo(repo))
    const fresh = nonProto.filter((repo) => !usedExamples.has(repo))
    for (const repo of fresh) usedExamples.add(repo)
    const picked = [...fresh, ...nonProto, ...protos].slice(0, EXAMPLE_REPOS)
    const examples = picked
      .map((repo) => `[\`${repo.split('/')[1]}\`](https://github.com/${repo})`)
      .join(' ')
    lines.push(
      `| [${name}](https://design-system.service.gov.uk/components/${name.replace(/^govuk-/, '')}/) | ${c.orgs ?? '—'} | ${c.govListRepos ?? '—'} | ${c.repos ?? '—'} | ${c.markupHits.toLocaleString('en-GB')} | ${examples || '—'} | ${c.truncated ? '⚠️' : ''} |`
    )
  }
  lines.push(
    ``,
    `## Top government orgs`,
    ``,
    `| Org | Classes used | Repos | Gov-list repos |`,
    `|---|---:|---:|---:|`,
    ...govOrgs
      .slice(0, 30)
      .map((o) => `| ${o.org} | ${o.classCount} | ${o.repos} | ${o.govListRepos} |`)
  )

  lines.push(``, `## Caveats`, ``, ...output.caveats.map((c) => `- ${c}`))

  return lines.join('\n') + '\n'
}
