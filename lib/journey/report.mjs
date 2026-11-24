/**
 * Turn saved journey results into a human-readable markdown report.
 *
 * Pure: takes the parsed per-service JSON files and returns markdown, so it can
 * be regenerated any time (for example after `journey-crawl --redetect`).
 */

import { probes } from './probes.mjs'

const WCAG = {
  '1.1.1': 'Non-text content',
  '1.2.1': 'Audio-only and video-only (prerecorded)',
  '1.2.2': 'Captions (prerecorded)',
  '1.2.3': 'Audio description or media alternative',
  '1.2.5': 'Audio description (prerecorded)',
  '1.3.1': 'Info and relationships',
  '1.3.2': 'Meaningful sequence',
  '1.3.3': 'Sensory characteristics',
  '1.3.4': 'Orientation',
  '1.3.5': 'Identify input purpose',
  '1.4.1': 'Use of colour',
  '1.4.2': 'Audio control',
  '1.4.3': 'Contrast (minimum)',
  '1.4.4': 'Resize text',
  '1.4.5': 'Images of text',
  '1.4.6': 'Contrast (enhanced)',
  '1.4.10': 'Reflow',
  '1.4.11': 'Non-text contrast',
  '1.4.12': 'Text spacing',
  '1.4.13': 'Content on hover or focus',
  '2.1.1': 'Keyboard',
  '2.1.2': 'No keyboard trap',
  '2.1.4': 'Character key shortcuts',
  '2.2.1': 'Timing adjustable',
  '2.2.2': 'Pause, stop, hide',
  '2.3.1': 'Three flashes or below threshold',
  '2.4.1': 'Bypass blocks',
  '2.4.2': 'Page titled',
  '2.4.3': 'Focus order',
  '2.4.4': 'Link purpose (in context)',
  '2.4.5': 'Multiple ways',
  '2.4.6': 'Headings and labels',
  '2.4.7': 'Focus visible',
  '2.4.9': 'Link purpose (link only)',
  '2.4.11': 'Focus not obscured (minimum)',
  '2.5.1': 'Pointer gestures',
  '2.5.3': 'Label in name',
  '2.5.7': 'Dragging movements',
  '2.5.8': 'Target size (minimum)',
  '3.1.1': 'Language of page',
  '3.1.2': 'Language of parts',
  '3.2.1': 'On focus',
  '3.2.2': 'On input',
  '3.2.3': 'Consistent navigation',
  '3.2.4': 'Consistent identification',
  '3.2.5': 'Change on request',
  '3.2.6': 'Consistent help',
  '3.3.1': 'Error identification',
  '3.3.2': 'Labels or instructions',
  '3.3.3': 'Error suggestion',
  '3.3.4': 'Error prevention (legal, financial, data)',
  '3.3.7': 'Redundant entry',
  '3.3.8': 'Accessible authentication (minimum)',
  '4.1.1': 'Parsing',
  '4.1.2': 'Name, role, value',
  '4.1.3': 'Status messages'
}

// What accessibility statements talk about, and the component it points to
const THEMES = [
  ['Screen readers and assistive technology', /screen ?reader|assistive tech|voice ?over|nvda|jaws|talkback|dragon/i],
  ['Keyboard use', /keyboard/i],
  ['Colour contrast', /contrast/i],
  ['Zoom, reflow and resizing', /zoom|reflow|resiz|magnif|320 ?px|text spacing/i],
  ['Focus', /\bfocus/i],
  ['PDFs and downloadable documents', /\bpdfs?\b|word document|excel|spreadsheet|downloadable|documents? (are|is|may)/i],
  ['Images and alt text', /alt text|alternative text|text alternative|images?\b/i],
  ['Error messages and validation', /error (message|summary)|validation|error identification/i],
  ['Autocomplete, combobox and typeahead', /autocomplete|combobox|typeahead|auto-?suggest|search suggest/i],
  ['Date inputs and date pickers', /date (input|field|picker)|date of birth|calendar/i],
  ['Tables', /\btables?\b/i],
  ['Radios and checkboxes', /radio|checkbox/i],
  ['Accordions, details and show/hide', /accordion|expand|collaps|show\/hide|details component|summary text/i],
  ['Tabs', /\btabs?\b/i],
  ['Maps', /\bmaps?\b/i],
  ['Video, audio and captions', /video|audio|caption|transcript|subtitle/i],
  ['Time-outs and sessions', /time-?out|session (expire|time)/i],
  ['CAPTCHA', /captcha/i],
  ['File upload', /upload/i],
  ['Third-party content or suppliers', /third[- ]party|supplier|payment provider|gov\.?uk pay|external (site|service|provider)|embedded/i],
  ['Headings', /\bheadings?\b/i],
  ['Status messages and live regions', /status message|aria-live|live region|4\.1\.3/i],
  ['Links', /\blinks?\b.{0,40}(text|purpose|descriptive|new window|tab)|opens? in a new/i],
  ['Modals and dialogs', /modal|dialog|pop-?up/i]
]

// Lines in statements that are contact boilerplate, not findings
const BOILERPLATE =
  /always looking to improve|listed below is non-accessible|following reasons|reasonable adjustment|not listed on this page|not meeting accessibility|report an accessibility|^(email|phone|telephone|textphone|opening)\b|monday to|\b0\d{3} ?\d{3}|@[a-z0-9.-]+\.[a-z]{2,}|call us|contact us/i

// Names too generic to say anything when they match only by name
const GENERIC = new Set(
  `main-content width-container grid-row row group main-wrapper heading visually-hidden button-group
  page-content link list list-item field data date time image message status filter number note
  menu nav navbar flex flexbox align body location topic widget blog url history support condition
  confirmation login logo action popup sidebar pane prose notice icon-button full-width
  page-component form-action form-input form-label form-element form-control cooky-page
  unordered-list link-item item-link nav-link nav-bar keyword`.split(/\s+/)
)

const SYSTEMS = [
  ['gem-c-', 'GOV.UK Publishing components'],
  ['x-govuk-', 'GOV.UK Prototype Kit community'],
  ['hmrc-', 'HMRC'],
  ['moj-', 'Ministry of Justice'],
  ['dwp-', 'DWP'],
  ['nhsuk-', 'NHS'],
  ['ons-', 'ONS'],
  ['dfe-', 'Department for Education'],
  ['hods-', 'Home Office (HODS)'],
  ['hmlr-', 'HM Land Registry'],
  ['ds-', 'Scottish Government'],
  ['tna-', 'The National Archives'],
  ['defra-', 'Defra']
]

// Frameworks and generic elements, not components anyone could reuse
const FRAMEWORKS = [
  ['Angular', /^(app-root|router-outlet)$/],
  ['Next.js', /^next-route-announcer$/],
  ['Salesforce Experience Cloud', /^(lightning-|siteforce-|community_|c-)/]
]
const FRAMEWORK_ELEMENTS = /^(app-root|router-outlet|next-route-announcer|lightning-|siteforce-|community_|c-|ng-|mat-)/
const FRAMEWORK_IFRAMES = /googletagmanager|google-analytics/
// Placeholders and framework roots that look like shared classes but are not
const PLACEHOLDER_CLASSES = /^app-(html|body|main)-class$|^app-root$/

const cell = (text) => String(text ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ')
const pct = (n, total) => (total ? `${Math.round((n / total) * 100)}%` : '0%')
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const bySize = (a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0])
const top = (map, n) => [...map].sort(bySize).slice(0, n)

/**
 * @param {Record<string, any>} journey
 */
function label(journey) {
  const url = new URL(journey.startUrl)
  const path = url.pathname.replace(/\/$/, '')
  const text = `${url.hostname.replace(/^www\./, '')}${path.length > 1 ? path : ''}`
  return text.length > 60 ? `${text.slice(0, 57)}...` : text
}

/**
 * @param {Record<string, any>} journey
 */
function link(journey) {
  return `[${cell(label(journey))}](${journey.startUrl})`
}

function addTo(map, key, value) {
  const set = map.get(key) ?? new Set()
  set.add(value)
  map.set(key, set)
}

/**
 * @param {string} reason
 */
function outcome(reason) {
  const key = reason.split(':')[0].split(' ')[0]
  return (
    {
      'observe-only': ['Reached the first question page', 'Stopped there on purpose: nothing is filled in or submitted.'],
      'no-next-step': ['No start button or form found', 'Often a search page, a JavaScript app, or a page with only links.'],
      'robots-disallowed': ['Skipped: robots.txt disallows it', 'Respected, never worked around.'],
      'robots-unavailable': ['Skipped: robots.txt could not be read', 'Mostly a 403 to a plain request. Treated as "do not crawl" to be safe.'],
      login: ['Start page leads to sign-in', 'Sign-in is never crawled.'],
      'blocked-navigation': ['Redirected to another host', 'Usually a sign-in or identity provider. Stopped before that page loaded.'],
      'bot-protection': ['Bot protection page', 'Respected, never worked around.'],
      captcha: ['CAPTCHA', 'Respected, never worked around.'],
      payment: ['Payment page', 'Payment is never crawled.'],
      'left-scope': ['Left the service', 'Redirected outside the allowed host or path.'],
      'navigation-error': ['Page failed to load', 'Timeouts and network errors.'],
      'final-step': ['Reached a final step', 'Stopped before submitting.']
    }[key] ?? [reason, '']
  )
}

/**
 * @param {Record<string, any>[]} journeys - Parsed per-service result files
 * @param {{ generatedAt?: string, clusters?: { clusters: { key: string, status: string }[] } }} [options]
 * @returns {string}
 */
export function buildJourneyReport(journeys, { generatedAt = new Date().toISOString(), clusters } = {}) {
  const observed = journeys.filter((j) => j.pages.some((p) => !p.kind))
  const pagesTotal = journeys.reduce((n, j) => n + j.pages.length, 0)
  const journeyPages = (j) => j.pages.filter((p) => !p.kind)

  // component key -> evidence
  const found = new Map()
  const prefixUse = new Map()
  const prefixClasses = new Map()
  const unmatched = new Map()
  const customElements = new Map()
  const iframes = new Map()
  const roles = new Map()

  for (const j of journeys) {
    for (const page of journeyPages(j)) {
      for (const c of page.components) {
        const entry = found.get(c.key) ?? {
          status: c.status,
          strong: new Map(),
          weak: new Map(),
          evidence: new Map()
        }
        const strong = c.confidence === 'class' || c.confidence === 'probe'
        const bucket = strong ? entry.strong : entry.weak
        if (!bucket.has(j.id)) bucket.set(j.id, { journey: j, page })
        for (const e of [...c.classes, ...c.probes]) entry.evidence.set(e, (entry.evidence.get(e) ?? 0) + 1)
        found.set(c.key, entry)

        if (c.confidence === 'class') {
          for (const cls of c.classes) {
            const system = SYSTEMS.find(([prefix]) => cls.startsWith(prefix))
            if (!system) continue
            addTo(prefixUse, system[1], j.id)
            const classes = prefixClasses.get(system[1]) ?? new Map()
            addTo(classes, cls, j.id)
            prefixClasses.set(system[1], classes)
          }
        }
      }
      for (const u of page.unmatched ?? []) {
        const system = SYSTEMS.find(([prefix]) => u.className.startsWith(prefix))
        if (system) {
          addTo(prefixUse, system[1], j.id)
          const classes = prefixClasses.get(system[1]) ?? new Map()
          addTo(classes, u.className, j.id)
          prefixClasses.set(system[1], classes)
        } else if (!u.className.startsWith('govuk-')) {
          addTo(unmatched, u.className, j.id)
        }
      }
      const d = page.discovery ?? {}
      for (const name of Object.keys(d.customElements ?? {})) addTo(customElements, name, j.id)
      for (const host of d.iframes ?? []) addTo(iframes, host, j.id)
      for (const role of Object.keys(d.roles ?? {})) addTo(roles, role, j.id)
    }
  }

  const lines = []
  const out = (text = '') => lines.push(text)

  // --- Accessibility statements
  const statements = journeys.filter((j) => j.accessibilityStatement && !j.accessibilityStatement.skipped)
  const compliance = { fully: [], partially: [], not: [], unstated: [] }
  const criteria = new Map()
  const themes = new Map(THEMES.map(([name]) => [name, new Set()]))
  const themeCandidates = new Map(THEMES.map(([name]) => [name, []]))
  const latest = []
  let problemLines = 0
  for (const j of statements) {
    const s = j.accessibilityStatement
    compliance[s.compliance ?? 'unstated'].push(j)
    for (const c of s.criteria ?? []) if (WCAG[c]) addTo(criteria, c, j.id)
    const findings = (s.problems ?? []).filter((p) => p.length > 25 && !BOILERPLATE.test(p))
    problemLines += findings.length
    for (const line of findings) {
      for (const [name, pattern] of THEMES) {
        if (!pattern.test(line)) continue
        themes.get(name).add(j.id)
        themeCandidates.get(name).push({ journey: j, line })
      }
    }
    const dates = (s.dates ?? []).map((d) => Date.parse(`${d} UTC`)).filter(Number.isFinite)
    if (dates.length) latest.push({ journey: j, date: Math.max(...dates) })
  }
  const skippedStatements = journeys.filter((j) => j.accessibilityStatement?.skipped).length
  const noStatementLink = observed.filter((j) => !j.accessibilityStatement).length

  // --- Summary
  const strongGaps = [...found].filter(([, e]) => e.status !== 'covered' && e.strong.size)

  // One check can count towards several clusters (a timeout dialog is a
  // `timeout`, a `session-timeout` and a `timeout-warning`). Show those as one row.
  const groups = strongGaps.map(([key]) => new Set([key]))
  for (const probe of probes) {
    const present = probe.keys.filter((key) => strongGaps.some(([k]) => k === key))
    if (present.length < 2) continue
    const merged = new Set()
    for (const key of present) {
      const index = groups.findIndex((g) => g.has(key))
      for (const k of groups[index]) merged.add(k)
      groups.splice(index, 1)
    }
    groups.push(merged)
  }
  const componentRows = groups
    .map((group) => {
      const entries = [...group].map((key) => [key, found.get(key)])
      const strong = new Map()
      const evidence = new Map()
      for (const [, e] of entries) {
        for (const [id, v] of e.strong) if (!strong.has(id)) strong.set(id, v)
        for (const [name, n] of e.evidence) evidence.set(name, (evidence.get(name) ?? 0) + n)
      }
      return {
        keys: entries.sort((a, b) => b[1].strong.size - a[1].strong.size).map(([key]) => key),
        status: [...new Set(entries.map(([, e]) => e.status))].join(' / '),
        strong,
        evidence
      }
    })
    .sort((a, b) => b.strong.size - a.strong.size)
  const reviewCount = journeys.filter((j) => j.needsReview).length

  out('# Service journey report')
  out()
  out(
    `Generated ${generatedAt.slice(0, 10)} from ${plural(journeys.length, 'service')} (${plural(pagesTotal, 'page')} observed). ` +
      'Every request was observe-only: GET requests, start buttons and links followed, no form filled in or submitted, ' +
      'sign-in and payment never crawled. Screenshots are linked as `screenshots/…` and live next to this file.'
  )
  out()
  out('## The short version')
  out()
  out(
    `- **Coverage is thin by design.** ${observed.length} of ${journeys.length} services (${pct(observed.length, journeys.length)}) gave at least one page; ` +
      `the rest were skipped (robots.txt, sign-in or bot protection). Because forms are never submitted, almost every journey stops at its first question page, ` +
      'so components that appear deeper (summary lists, error messages, check-your-answers) are mostly **not** seen.'
  )
  const topStrong = componentRows
    .filter((row) => !row.keys.includes('accessibility-statement'))
    .slice(0, 4)
    .map((row) => `${row.keys.map((k) => `\`${k}\``).join(' / ')} (${row.strong.size})`)
  out(
    `- **Components not in GOV.UK Frontend that services actually build or use:** ${topStrong.join(', ')}. ` +
      'These are the strongest signals: detected by a class or a structural check, not just a name.'
  )
  const stillNotFound = probes
    .flatMap((p) => p.keys)
    .filter((key, i, all) => all.indexOf(key) === i && !found.has(key) && (!clusters || clusters.clusters.some((c) => c.key === key)))
  out(
    `- **Checked for and not seen anywhere:** ${stillNotFound.slice(0, 8).map((k) => `\`${k}\``).join(', ')}${stillNotFound.length > 8 ? ` and ${stillNotFound.length - 8} more` : ''}. ` +
      'Absence here means "not on the pages we reached", not "nobody builds it".'
  )
  if (statements.length) {
    out(
      `- **Accessibility statements (${statements.length} read):** ${compliance.partially.length} partially compliant, ` +
        `${compliance.fully.length} fully compliant, ${compliance.not.length} not compliant. ` +
        `The most-cited failures are WCAG ${[...criteria].sort(bySize).slice(0, 3).map(([c]) => `${c} ${WCAG[c]}`).join(', ')}.`
    )
    const topTheme = [...themes].sort(bySize)[0]
    if (topTheme?.[1].size) {
      out(`- **The most common subject in the "known problems" sections is ${topTheme[0].toLowerCase()}** (${plural(topTheme[1].size, 'statement')}).`)
    }
  }
  out()

  // --- Outcomes
  out('## How far the crawl got')
  out()
  out('| Outcome | Services | What it means |')
  out('|---|---|---|')
  const outcomeGroups = new Map()
  for (const j of journeys) {
    const [name, note] = outcome(j.stopReason ?? 'unknown')
    const group = outcomeGroups.get(name) ?? { note, ids: new Set() }
    group.ids.add(j.id)
    outcomeGroups.set(name, group)
  }
  for (const [name, { note, ids }] of [...outcomeGroups].sort((a, b) => b[1].ids.size - a[1].ids.size)) {
    out(`| ${cell(name)} | ${ids.size} | ${cell(note)} |`)
  }
  out()
  const depth = new Map()
  for (const j of journeys) {
    const n = journeyPages(j).length
    depth.set(n, (depth.get(n) ?? 0) + 1)
  }
  out(
    `Journey depth: ${[...depth].sort((a, b) => a[0] - b[0]).map(([n, count]) => `${count} service${count === 1 ? '' : 's'} with ${n} page${n === 1 ? '' : 's'}`).join(', ')} ` +
      '(not counting accessibility statements).'
  )
  out()

  // --- Components
  out('## Components not in GOV.UK Frontend')
  out()
  out(
    'Services where the component was found by a class or by a structural check (see [probes.mjs](../../lib/journey/probes.mjs)). ' +
      `Out of ${plural(observed.length, 'service')} that gave a page. Examples link to the service and to the screenshot of the page where it was seen.`
  )
  out()
  out('| Component | Cluster status | Services | Evidence | Examples |')
  out('|---|---|---|---|---|')
  for (const row of componentRows) {
    const examples = [...row.strong.values()]
      .slice(0, 2)
      .map(({ journey, page }) =>
        page.screenshot ? `${link(journey)} ([screenshot](${page.screenshot}))` : link(journey)
      )
      .join('<br>')
    const evidence = [...row.evidence].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => `\`${cell(name)}\``).join(', ')
    out(
      `| ${row.keys.map((k) => `\`${k}\``).join('<br>')} | ${row.status} | ${row.strong.size} (${pct(row.strong.size, observed.length)}) | ${evidence} | ${examples} |`
    )
  }
  out()

  const weak = [...found]
    .filter(([key, e]) => e.status !== 'covered' && !e.strong.size && e.weak.size >= 2 && !GENERIC.has(key))
    .sort((a, b) => b[1].weak.size - a[1].weak.size)
  if (weak.length) {
    out('### Weaker signals: matched by name only')
    out()
    out(
      'The class or id name matches a cluster, but nothing confirms it behaves like that component. Names on at least two services, with generic layout words removed. Treat as leads to check, not findings.'
    )
    out()
    out('| Component | Services | Names seen |')
    out('|---|---|---|')
    for (const [key, e] of weak.slice(0, 25)) {
      const names = [...e.evidence].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n]) => `\`${cell(n)}\``).join(', ')
      out(`| \`${key}\` | ${e.weak.size} | ${names} |`)
    }
    out()
  }

  const covered = [...found]
    .filter(([, e]) => e.status === 'covered')
    .map(([key, e]) => [key, new Map([...e.strong, ...e.weak])])
    .sort(bySize)
    .slice(0, 12)
  if (covered.length) {
    out('### Already in GOV.UK Frontend')
    out()
    out(`Most-seen: ${covered.map(([key, services]) => `\`${key}\` (${services.size})`).join(', ')}.`)
    out()
  }

  // --- Community design systems
  out('## Other design systems in the wild')
  out()
  out('Services using another organisation\'s component classes. These are consumers of someone else\'s component, evidence of which implementations teams reach for.')
  out()
  if (prefixUse.size) {
    out('| Design system | Services | Most-used classes |')
    out('|---|---|---|')
    for (const [system, set] of top(prefixUse, 12)) {
      const classes = top(prefixClasses.get(system), 4).map(([c, s]) => `\`${cell(c)}\` (${s.size})`).join(', ')
      out(`| ${system} | ${set.size} | ${classes} |`)
    }
  } else {
    out('None found.')
  }
  out()

  // --- Accessibility
  out('## Accessibility statements')
  out()
  out(
    `${plural(statements.length, 'statement')} read${skippedStatements ? `, ${skippedStatements} skipped (robots.txt or sign-in)` : ''}; ` +
      `${noStatementLink} services had no accessibility link on the pages reached. ` +
      'Statements are parsed with simple rules, so counts are approximate.'
  )
  out()
  out('| Compliance stated | Statements |')
  out('|---|---|')
  for (const [name, list] of [['Fully compliant', compliance.fully], ['Partially compliant', compliance.partially], ['Not compliant', compliance.not], ['No level stated', compliance.unstated]]) {
    out(`| ${name} | ${list.length} (${pct(list.length, statements.length)}) |`)
  }
  out()

  out('### Most-cited WCAG criteria')
  out()
  out('How many services\' statements mention each criterion.')
  out()
  out('| Criterion | Name | Statements |')
  out('|---|---|---|')
  for (const [c, set] of top(criteria, 15)) out(`| ${c} | ${WCAG[c]} | ${set.size} |`)
  out()

  const themeRows = [...themes].filter(([, set]) => set.size).sort(bySize)
  if (themeRows.length) {
    out('### What the "known problems" sections talk about')
    out()
    out(`Keyword match across ${plural(problemLines, 'problem line')} (contact details and boilerplate removed). One example each.`)
    out()
    out('| Subject | Statements | Example |')
    out('|---|---|---|')
    const usedServices = new Set()
    for (const [name, set] of themeRows.slice(0, 14)) {
      // Prefer a short, self-contained line from a service not already quoted
      const candidates = themeCandidates
        .get(name)
        .sort((a, b) => Number(usedServices.has(a.journey.id)) - Number(usedServices.has(b.journey.id)) || a.line.length - b.line.length)
      const ex = candidates.find((c) => c.line.length >= 50) ?? candidates[0]
      usedServices.add(ex.journey.id)
      const text = ex.line.length > 180 ? `${ex.line.slice(0, 177)}...` : ex.line
      out(`| ${name} | ${set.size} | "${cell(text)}" ([${cell(label(ex.journey))}](${ex.journey.accessibilityStatement.url})) |`)
    }
    out()
  }

  if (compliance.not.length) {
    out('### Statements that say "not compliant"')
    out()
    for (const j of compliance.not) out(`- ${link(j)}: [statement](${j.accessibilityStatement.url})`)
    out()
  }

  if (latest.length) {
    const now = Date.parse(generatedAt)
    const years = (ms) => (now - ms) / (365.25 * 24 * 3600 * 1000)
    const old = latest.filter((l) => years(l.date) > 3)
    out('### How recent are they?')
    out()
    out(
      `Using the latest date mentioned in each statement (prepared, tested or updated): ${latest.filter((l) => years(l.date) <= 1).length} within the last year, ` +
        `${latest.filter((l) => years(l.date) > 1 && years(l.date) <= 3).length} one to three years ago, ${old.length} more than three years ago.`
    )
    if (old.length) {
      out()
      out('<details><summary>Oldest statements</summary>')
      out()
      for (const l of old.sort((a, b) => a.date - b.date).slice(0, 15)) {
        out(`- ${new Date(l.date).toISOString().slice(0, 10)}: ${link(l.journey)} ([statement](${l.journey.accessibilityStatement.url}))`)
      }
      out()
      out('</details>')
    }
    out()
  }

  // --- Discovery
  out('## Things nobody has listed')
  out()
  out('Signals from pages that point at widgets or tools outside the audit list.')
  out()
  const thirdParty = top(iframes, 40).filter(([host]) => host && !FRAMEWORK_IFRAMES.test(host))
  if (thirdParty.length) {
    out('**Embedded third-party frames** (chat, maps, video and sign-in widgets):')
    out()
    for (const [host, set] of thirdParty.slice(0, 12)) out(`- \`${host}\`: ${plural(set.size, 'service')}`)
    out()
  }
  const widgets = top(roles, 12)
  if (widgets.length) {
    out(`**ARIA widget roles in use:** ${widgets.map(([r, s]) => `\`${r}\` (${s.size})`).join(', ')}.`)
    out()
  }
  const custom = top(customElements, 60).filter(([name]) => !name.startsWith('govuk-') && !FRAMEWORK_ELEMENTS.test(name))
  if (custom.length) {
    out(`**Custom elements (web components):** ${custom.slice(0, 12).map(([n, s]) => `\`<${n}>\` (${s.size})`).join(', ')}.`)
    out()
  }
  const frameworks = FRAMEWORKS.map(([name, pattern]) => {
    const ids = new Set()
    for (const [element, set] of customElements) if (pattern.test(element)) for (const id of set) ids.add(id)
    return [name, ids]
  }).filter(([, ids]) => ids.size)
  if (frameworks.length) {
    out(`**Front-end frameworks spotted** (from framework elements): ${frameworks.map(([n, ids]) => `${n} (${ids.size})`).join(', ')}.`)
    out()
  }
  const own = top(unmatched, 60).filter(([cls, set]) => set.size >= 2 && !PLACEHOLDER_CLASSES.test(cls))
  if (own.length) {
    out('**Prefixed classes shared across services that match no cluster** (candidates to add to the audit):')
    out()
    for (const [cls, set] of own.slice(0, 15)) out(`- \`${cls}\`: ${plural(set.size, 'service')}`)
    out()
  }

  // --- Review
  out('## Journeys that need a human look')
  out()
  const review = journeys.filter((j) => j.needsReview)
  out(
    `${reviewCount} services ended somewhere the crawler could not explain (no start button, page failed, blocked redirect). ` +
      'Page HTML for most is in `.cache/journeys/<id>/`.'
  )
  out()
  if (review.length) {
    out('<details><summary>List</summary>')
    out()
    for (const j of review.sort((a, b) => label(a).localeCompare(label(b)))) {
      out(`- ${link(j)}: ${cell((j.stopReason ?? '').slice(0, 80))}`)
    }
    out()
    out('</details>')
    out()
  }

  // --- Method
  out('## How to read this')
  out()
  out('- Detection is from the page HTML, in layers: a known class prefix (`class`), a name matching a cluster (`name`, weaker), a name inside a longer name (`partial`, weakest) and structural checks (`probe`). Only `class` and `probe` are treated as strong.')
  out('- "Services" counts a service once however many pages show the component.')
  out('- The sample is the list in [services.txt](../../lib/journey/services.txt), reached from its first page, so it describes those services\' entry points, not everything they ship.')
  out('- Re-run detection on saved HTML with `npm run journey -- --redetect`, then rebuild this report with `npm run journey:report`.')
  out()

  return `${lines.join('\n')}\n`
}
