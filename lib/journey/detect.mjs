/**
 * Detect which audit components appear in a page's HTML.
 *
 * Three layers, strongest first:
 *
 * 1. class: a `prefix-name` class (or `data-module`) with a prefix the audit
 *    knows, looked up against the cluster members in clusters.json.
 * 2. name: most clusters (about 80%) have no prefix because they were found as
 *    files in service repositories, so class names, ids, `data-*` values and
 *    custom element names are also compared with each cluster's name and
 *    aliases, prefix or not. Aliases marked `strict` (generic words like `map`)
 *    only match exactly; others also match inside longer names (`app-qr-code`).
 * 3. probe: curated structural checks in probes.mjs for components with no
 *    naming signal, such as QR codes and dark mode toggles.
 *
 * Prefixed classes that match nothing are listed as `unmatched`, and
 * `discoverSignals` records widgets nobody has listed (custom elements,
 * dialogs, iframes, widget roles) so unknown components can be found too.
 */

import { JSDOM } from 'jsdom'

import { toKey } from '../names.mjs'
import { probes as defaultProbes } from './probes.mjs'

// Prefixes that identify a service's own components rather than a design system
const LOCAL_PREFIXES = ['app-', 'hmcts-', 'dps-', 'defra-', 'gds-']

const CONFIDENCE = ['class', 'name', 'probe', 'partial']
const ID_ATTRIBUTES = ['id', 'data-module', 'data-component', 'data-testid', 'data-qa', 'data-cy']
const MIN_KEY_LENGTH = 3
const MAX_TOKEN_SEGMENTS = 6

/**
 * @typedef {{ key: string, name: string, status: string }} ClusterRef
 */

/**
 * Build the lookups from clusters.json.
 *
 * @param {{ clusters: { key: string, name: string, status: string, aliases?: { key: string, strict?: boolean }[], members: { prefix?: string, name: string, raw?: string, kind: string, ours: boolean }[] }[] }} data
 * @param {{ probes?: typeof defaultProbes }} [options]
 */
export function buildDetectionIndex(data, { probes = defaultProbes } = {}) {
  /** @type {Map<string, ClusterRef & { ours: boolean }>} */
  const classes = new Map()
  const prefixes = new Set(LOCAL_PREFIXES)
  /** @type {Map<string, { cluster: ClusterRef, strict: boolean }[]>} */
  const names = new Map()
  /** @type {Map<string, { key: string, segments: string[], cluster: ClusterRef }[]>} */
  const partial = new Map()
  /** @type {Map<string, ClusterRef>} */
  const clusterByKey = new Map()

  for (const cluster of data.clusters) {
    const ref = { key: cluster.key, name: cluster.name, status: cluster.status }
    clusterByKey.set(cluster.key, ref)

    for (const member of cluster.members) {
      if (!member.prefix || member.kind !== 'component') continue
      prefixes.add(member.prefix)
      const memberNames = new Set([member.name, (member.raw ?? '').replace(/_/g, '-').toLowerCase()])
      for (const name of memberNames) {
        if (!name) continue
        const className = `${member.prefix}${name}`.toLowerCase().replace(/_/g, '-')
        const existing = classes.get(className)
        // Prefer the cluster where the class is one of our own components
        if (!existing || (member.ours && !existing.ours)) {
          classes.set(className, { ...ref, ours: member.ours })
        }
      }
    }

    const aliasList = [{ key: cluster.key, strict: false }, ...(cluster.aliases ?? [])]
    for (const alias of aliasList) {
      const key = toKey(alias.key)
      if (key.length < MIN_KEY_LENGTH) continue
      const strict = Boolean(alias.strict)
      const entries = names.get(key) ?? []
      if (!entries.some((e) => e.cluster.key === cluster.key)) {
        entries.push({ cluster: ref, strict })
        names.set(key, entries)
      }
      // Only multi-word, non-strict aliases may match inside longer names
      const segments = key.split('-')
      if (!strict && segments.length >= 2) {
        const list = partial.get(segments[0]) ?? []
        list.push({ key, segments, cluster: ref })
        partial.set(segments[0], list)
      }
    }
  }

  const activeProbes = probes
    .map((probe) => ({
      ...probe,
      clusters: probe.keys.map((key) => clusterByKey.get(key)).filter(Boolean)
    }))
    .filter((probe) => probe.clusters.length)

  const ordered = [...prefixes].sort((a, b) => b.length - a.length)
  return { classes, prefixes: ordered, names, partial, probes: activeProbes }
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
 * Comparison key for a token: prefixes stripped, kebab-cased, singular.
 *
 * @param {string} token
 */
function tokenKey(token) {
  // Split camelCase (ids like timePicker) before lowercasing
  return toKey(token.split('__')[0].split('--')[0].replace(/^js-/i, ''))
}

/**
 * @param {Element} element
 * @param {string[]} attrs
 */
function probeText(element, attrs) {
  return attrs
    .map((attr) => (attr === 'text' ? element.textContent : (element.getAttribute(attr) ?? '')))
    .join(' ')
}

/**
 * @param {Document} document
 * @param {{ selector: string, attrs?: string[], pattern?: RegExp }} rule
 */
function ruleMatches(document, rule) {
  let elements
  try {
    elements = [...document.querySelectorAll(rule.selector)]
  } catch {
    return 0
  }
  if (!rule.pattern) return elements.length
  const attrs = rule.attrs ?? ['text']
  return elements.filter((el) =>
    rule.pattern.test(probeText(el, attrs).replace(/\s+/g, ' ').trim())
  ).length
}

/**
 * @param {string} html
 * @param {ReturnType<typeof buildDetectionIndex>} index
 * @returns {{
 *   components: { key: string, name: string, status: string, classes: string[], probes: string[], count: number, confidence: string }[],
 *   unmatched: { className: string, count: number }[]
 * }}
 */
export function detectComponents(html, index) {
  const { document } = new JSDOM(html).window

  /** @type {Map<string, { ref: ClusterRef, classes: Set<string>, probes: Set<string>, count: number, via: Set<string> }>} */
  const found = new Map()
  const addHit = (ref, via, label, count = 1, kind = 'classes') => {
    const entry = found.get(ref.key) ?? {
      ref: { key: ref.key, name: ref.name, status: ref.status },
      classes: new Set(),
      probes: new Set(),
      count: 0,
      via: new Set()
    }
    entry[kind].add(label)
    entry.via.add(via)
    entry.count += count
    found.set(ref.key, entry)
  }

  const prefixed = new Map()
  const nameMatched = new Set()

  for (const element of document.querySelectorAll('*')) {
    const classTokens = (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
    const otherTokens = ID_ATTRIBUTES.flatMap((attr) =>
      (element.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean)
    )
    const tag = element.localName
    if (tag.includes('-')) otherTokens.push(tag)

    // Each element counts once per cluster, however many of its tokens point at it
    const seen = new Set()

    for (const token of [...classTokens, ...otherTokens]) {
      // Spacing and visibility helpers such as govuk-!-margin-bottom-4
      if (token.includes('!-')) continue
      const block = blockName(token)
      const isPrefixed = index.prefixes.some((prefix) => block.startsWith(prefix))

      const exact = index.classes.get(block)
      if (exact) {
        if (!seen.has(exact.key)) addHit(exact, 'class', block)
        seen.add(exact.key)
        continue
      }
      if (isPrefixed) prefixed.set(block, (prefixed.get(block) ?? 0) + 1)

      // A govuk- class that is not a component class is GOV.UK's own layout,
      // typography or helper (govuk-grid-row, govuk-body), not a community build
      if (block.startsWith('govuk-')) continue

      const key = tokenKey(token)
      if (key.length < MIN_KEY_LENGTH) continue

      for (const { cluster } of index.names.get(key) ?? []) {
        if (seen.has(cluster.key)) continue
        seen.add(cluster.key)
        nameMatched.add(block)
        addHit(cluster, 'name', block)
      }

      const segments = key.split('-')
      if (segments.length > MAX_TOKEN_SEGMENTS) continue
      for (let start = 0; start < segments.length; start++) {
        for (const candidate of index.partial.get(segments[start]) ?? []) {
          if (seen.has(candidate.cluster.key)) continue
          const slice = segments.slice(start, start + candidate.segments.length)
          if (slice.join('-') !== candidate.key) continue
          seen.add(candidate.cluster.key)
          addHit(candidate.cluster, 'partial', block)
        }
      }
    }
  }

  for (const probe of index.probes) {
    const counts = (probe.any ?? probe.all).map((rule) => ruleMatches(document, rule))
    const matched = probe.any ? counts.some(Boolean) : counts.every(Boolean)
    if (!matched) continue
    const count = probe.any ? counts.reduce((a, b) => a + b, 0) : Math.min(...counts)
    for (const ref of probe.clusters) addHit(ref, 'probe', probe.id, count, 'probes')
  }

  const components = [...found.values()]
    .map(({ ref, classes, probes: probeIds, count, via }) => ({
      ...ref,
      classes: [...classes].sort(),
      probes: [...probeIds].sort(),
      count,
      confidence: CONFIDENCE.find((level) => via.has(level))
    }))
    .sort((a, b) => a.key.localeCompare(b.key))

  // Prefixed classes that neither the prefix lookup nor a name matched
  const unmatched = [...prefixed]
    .filter(([block]) => !nameMatched.has(block))
    .map(([className, count]) => ({ className, count }))
    .sort((a, b) => a.className.localeCompare(b.className))

  return { components, unmatched }
}

const WIDGET_ROLES = [
  'dialog', 'alertdialog', 'tablist', 'tab', 'tabpanel', 'switch', 'slider', 'progressbar',
  'tooltip', 'menu', 'menubar', 'combobox', 'listbox', 'tree', 'treegrid', 'grid', 'feed',
  'status', 'alert', 'search'
]

/**
 * Signals for widgets nobody has listed: custom elements, ARIA widget roles,
 * embedded frames and media. Cheap to store and useful for spotting new
 * components worth adding to the audit.
 *
 * @param {string} html
 */
export function discoverSignals(html) {
  const { document } = new JSDOM(html).window
  const count = (selector) => document.querySelectorAll(selector).length

  const customElements = {}
  for (const element of document.querySelectorAll('*')) {
    if (element.localName.includes('-')) {
      customElements[element.localName] = (customElements[element.localName] ?? 0) + 1
    }
  }

  const roles = {}
  for (const role of WIDGET_ROLES) {
    const total = count(`[role=${role}]`)
    if (total) roles[role] = total
  }

  const iframes = new Set()
  for (const frame of document.querySelectorAll('iframe[src]')) {
    try {
      iframes.add(new URL(frame.getAttribute('src'), 'https://base.invalid/').hostname)
    } catch {
      // Ignore malformed URLs
    }
  }
  iframes.delete('base.invalid')

  const signals = {
    customElements,
    roles,
    iframes: [...iframes].sort(),
    dialogs: count('dialog'),
    canvas: count('canvas'),
    svg: count('svg'),
    video: count('video'),
    audio: count('audio'),
    contentEditable: count('[contenteditable=true]'),
    colorScheme: document.querySelector('meta[name=color-scheme]')?.getAttribute('content') ?? undefined
  }
  // Drop empty entries so the JSON stays small
  return Object.fromEntries(
    Object.entries(signals).filter(([, value]) =>
      Array.isArray(value)
        ? value.length
        : value && typeof value === 'object'
          ? Object.keys(value).length
          : Boolean(value)
    )
  )
}
