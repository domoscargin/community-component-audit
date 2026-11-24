/**
 * Detect which audit components appear in a page's HTML.
 *
 * Detection is class-name based: every `prefix-name` class (and `data-module`
 * value) with a prefix the audit knows about is looked up against the cluster
 * members in clusters.json. Anything with a known prefix that matches nothing
 * is reported separately, so unknown `app-` widgets and unmatched components
 * can be reviewed by hand.
 */

import { JSDOM } from 'jsdom'

// Prefixes that identify a service's own components rather than a design system
const LOCAL_PREFIXES = ['app-', 'hmcts-', 'dps-', 'defra-', 'gds-']

/**
 * Build a lookup from class name to cluster from clusters.json.
 *
 * @param {{ clusters: { key: string, name: string, status: string, members: { prefix?: string, name: string, raw?: string, kind: string, ours: boolean }[] }[] }} data
 */
export function buildDetectionIndex(data) {
  /** @type {Map<string, { key: string, name: string, status: string, ours: boolean }>} */
  const classes = new Map()
  const prefixes = new Set(LOCAL_PREFIXES)

  for (const cluster of data.clusters) {
    for (const member of cluster.members) {
      if (!member.prefix || member.kind !== 'component') continue
      prefixes.add(member.prefix)
      const names = new Set([member.name, (member.raw ?? '').replace(/_/g, '-').toLowerCase()])
      for (const name of names) {
        if (!name) continue
        const className = `${member.prefix}${name}`.toLowerCase().replace(/_/g, '-')
        const existing = classes.get(className)
        // Prefer the cluster where the class is one of our own components
        if (!existing || (member.ours && !existing.ours)) {
          classes.set(className, {
            key: cluster.key,
            name: cluster.name,
            status: cluster.status,
            ours: member.ours
          })
        }
      }
    }
  }

  const ordered = [...prefixes].sort((a, b) => b.length - a.length)
  return { classes, prefixes: ordered }
}

/**
 * Block-level class name, without BEM element or modifier suffixes.
 *
 * @param {string} token
 */
function blockName(token) {
  return token.split('__')[0].split('--')[0].replace(/_/g, '-').toLowerCase()
}

/**
 * @param {string} html
 * @param {ReturnType<typeof buildDetectionIndex>} index
 * @returns {{
 *   components: { key: string, name: string, status: string, classes: string[], count: number }[],
 *   unmatched: { className: string, count: number }[]
 * }}
 */
export function detectComponents(html, index) {
  const { document } = new JSDOM(html).window
  const counts = new Map()

  // Each element counts once per component, however many of its classes,
  // modifiers and data-module values point at it
  for (const element of document.querySelectorAll('[class], [data-module]')) {
    const tokens = [
      ...(element.getAttribute('class') ?? '').split(/\s+/),
      ...(element.getAttribute('data-module') ?? '').split(/\s+/)
    ]
    const blocks = new Set()
    for (const token of tokens) {
      // Spacing and visibility helpers such as govuk-!-margin-bottom-4
      if (!token || token.includes('!-')) continue
      const block = blockName(token)
      if (index.prefixes.some((prefix) => block.startsWith(prefix))) blocks.add(block)
    }
    for (const block of blocks) counts.set(block, (counts.get(block) ?? 0) + 1)
  }

  const byCluster = new Map()
  const unmatched = []

  for (const [className, count] of counts) {
    const cluster = index.classes.get(className)
    if (!cluster) {
      unmatched.push({ className, count })
      continue
    }
    const entry = byCluster.get(cluster.key) ?? { ...cluster, classes: [], count: 0 }
    entry.classes.push(className)
    entry.count += count
    byCluster.set(cluster.key, entry)
  }

  return {
    components: [...byCluster.values()]
      .map(({ ours, ...entry }) => ({ ...entry, classes: entry.classes.sort() }))
      .sort((a, b) => a.key.localeCompare(b.key)),
    unmatched: unmatched.sort((a, b) => a.className.localeCompare(b.className))
  }
}
