/**
 * Read an accessibility statement page.
 *
 * Statements follow the government template, so the wording is fairly
 * predictable: a compliance sentence ("partially compliant with the WCAG 2.2
 * AA standard") and a "Non-accessible content" section listing known problems,
 * usually with WCAG success criteria. Anything unusual is left to a human.
 */

import { JSDOM } from 'jsdom'

const LINK_TEXT = /^accessibility(\s+statement)?$/i
const COMPLIANCE = [
  ['not', /\bnot compliant\b|\bnon-?compliant\b/i],
  ['partially', /\bpartially compliant\b|\bpartly compliant\b/i],
  ['fully', /\bfully compliant\b/i]
]
const PROBLEM_HEADING =
  /non-?accessible content|not accessible|known (issues|problems)|accessibility problems|parts of this (service|website) (that )?(are|aren.t) (fully )?accessible/i
const CRITERION = /\b[1-4]\.\d{1,2}\.\d{1,2}\b/g

const clean = (value) => (value ?? '').replace(/\s+/g, ' ').trim()

/**
 * Find accessibility statement links in a page's HTML, footer links first.
 *
 * @param {string} html
 * @param {string} baseUrl
 * @returns {string[]}
 */
export function findStatementLinks(html, baseUrl) {
  const { document } = new JSDOM(html).window
  const found = []
  for (const link of document.querySelectorAll('a[href]')) {
    if (!LINK_TEXT.test(clean(link.textContent))) continue
    try {
      const url = new URL(link.getAttribute('href'), baseUrl)
      if (!/^https?:$/.test(url.protocol)) continue
      found.push({ href: url.href, footer: Boolean(link.closest('footer')) })
    } catch {
      // Ignore malformed hrefs
    }
  }
  return [...new Set(found.sort((a, b) => Number(b.footer) - Number(a.footer)).map((l) => l.href))]
}

/**
 * Summarise an accessibility statement.
 *
 * @param {string} html
 * @returns {{
 *   compliance: 'fully' | 'partially' | 'not' | undefined,
 *   criteria: string[],
 *   problems: string[],
 *   dates: string[],
 *   looksLikeStatement: boolean
 * }}
 */
export function parseStatement(html) {
  const { document } = new JSDOM(html).window
  const main = document.querySelector('main, [role=main]') ?? document.body
  const text = clean(main.textContent)

  const compliance = COMPLIANCE.find(([, pattern]) => pattern.test(text))?.[0]

  // Problems are the list items and paragraphs under each matching heading
  const problems = []
  for (const heading of main.querySelectorAll('h2, h3')) {
    if (!PROBLEM_HEADING.test(clean(heading.textContent))) continue
    const level = Number(heading.tagName[1])
    for (let node = heading.nextElementSibling; node; node = node.nextElementSibling) {
      if (/^H[1-6]$/.test(node.tagName) && Number(node.tagName[1]) <= level) break
      const items = node.matches('ul, ol') ? [...node.querySelectorAll('li')] : [node]
      for (const item of items) {
        const line = clean(item.textContent)
        if (line.length > 3) problems.push(line.slice(0, 400))
      }
    }
  }

  const dates = [
    ...new Set(
      [
        ...text.matchAll(
          /(?:prepared|published|reviewed|tested|last updated|updated)[^.]{0,60}?\b(\d{1,2} [A-Z][a-z]+ \d{4})/g
        )
      ].map((m) => m[1])
    )
  ]

  return {
    compliance,
    criteria: [...new Set(text.match(CRITERION) ?? [])].sort(),
    problems: problems.slice(0, 40),
    dates,
    looksLikeStatement: /accessibility statement/i.test(text) || compliance !== undefined
  }
}
