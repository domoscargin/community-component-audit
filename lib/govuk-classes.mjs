/**
 * Extract GOV.UK Frontend class names from the compiled stylesheet and
 * build GitHub code search queries for them.
 *
 * Class names come from the compiled CSS rather than the SCSS source
 * because the source builds many names with Sass interpolation.
 */

const CLASS_SELECTOR = /\.(govuk-(?:\\!|[\w-])+)/g

/**
 * Class selectors used in a compiled govuk-frontend stylesheet.
 * CSS escaping is undone (`govuk-\!-margin-0` → `govuk-!-margin-0`).
 *
 * @param {string} css
 * @returns {string[]} Sorted unique class names
 */
export function extractClasses(css) {
  const classes = new Set()
  for (const match of css.matchAll(CLASS_SELECTOR)) {
    classes.add(match[1].replace(/\\!/g, '!'))
  }
  return [...classes].sort()
}

/**
 * Exclusions that keep the `markup` query to templates, views and other
 * genuine usage: vendored compiled stylesheets and JavaScript contain every
 * class but are not usage.
 */
const MARKUP_EXCLUSIONS = [
  '-language:css',
  '-language:scss',
  '-language:less',
  '-language:javascript',
  '-path:node_modules'
]

/**
 * GitHub code search queries for one class.
 * - `all`: every indexed file, including vendored compiled assets
 * - `markup`: excludes stylesheets, JavaScript and node_modules
 *
 * Caveat: legacy code search tokenises on punctuation, so a quoted base
 * class like `"govuk-button"` also matches `govuk-button--start`. Counts
 * for base classes therefore include their modifiers.
 *
 * @param {string} className
 * @param {object} [options]
 * @param {string[]} [options.excludeOrgs] - Orgs to exclude (the design system's own by default)
 */
export function searchQueries(className, { excludeOrgs = ['alphagov'] } = {}) {
  const quoted = `"${className}"`
  const orgs = excludeOrgs.map((org) => `-org:${org}`).join(' ')
  return {
    all: `${quoted} ${orgs}`.trim(),
    markup: `${quoted} ${orgs} ${MARKUP_EXCLUSIONS.join(' ')}`.trim()
  }
}

/**
 * Languages used to shard markup queries that pass GitHub's 1000-result
 * search cap, in rough order of expected govuk-frontend usage. Only used
 * when a class has more markup hits than the result cap.
 */
export const SHARD_LANGUAGES = [
  'html',
  'nunjucks',
  'erb',
  'razor',
  'php',
  'twig',
  'markdown',
  'liquid',
  'handlebars',
  'vue',
  'svelte'
]

/**
 * Invert per-class repo lists into by-repo and by-org indexes.
 *
 * @param {Record<string, { repoList?: string[] }>} classes
 * @param {object} [options]
 * @param {(repo: string) => boolean} [options.isGovList]
 * @param {(repo: string) => boolean} [options.isPrototype]
 */
export function invertUsage(classes, { isGovList = () => false, isPrototype = () => false } = {}) {
  const repos = new Map()
  const orgs = new Map()

  for (const [className, usage] of Object.entries(classes)) {
    for (const repo of usage.repoList ?? []) {
      const org = repo.split('/')[0]

      if (!repos.has(repo)) {
        repos.set(repo, {
          org,
          govList: isGovList(repo),
          prototype: isPrototype(repo),
          classes: []
        })
      }
      repos.get(repo).classes.push(className)

      if (!orgs.has(org)) {
        orgs.set(org, { repos: new Set(), classes: new Set() })
      }
      const orgEntry = orgs.get(org)
      orgEntry.repos.add(repo)
      orgEntry.classes.add(className)
    }
  }

  const byRepo = Object.fromEntries(
    [...repos]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([repo, entry]) => [repo, { ...entry, classes: entry.classes.sort() }])
  )

  const govRepoByOrg = new Map()
  for (const [repo, entry] of repos) {
    if (!entry.govList) continue
    const set = govRepoByOrg.get(entry.org) ?? new Set()
    set.add(repo)
    govRepoByOrg.set(entry.org, set)
  }

  const byOrg = Object.fromEntries(
    [...orgs]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([org, entry]) => [
        org,
        {
          repos: entry.repos.size,
          repoList: [...entry.repos].sort(),
          classCount: entry.classes.size,
          classes: [...entry.classes].sort(),
          govListRepos: govRepoByOrg.get(org)?.size ?? 0
        }
      ])
  )

  return { byRepo, byOrg }
}
