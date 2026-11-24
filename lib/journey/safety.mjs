/**
 * Safety policy for the journey crawler.
 *
 * Everything here is pure (no browser, no network) so it can be unit tested.
 * The crawler never acts without asking these functions first, and the request
 * guard enforces the same rules at the network layer, so a bug in the driver
 * cannot send an unapproved POST.
 */

export const MODES = ['observe', 'empty', 'journey']

// Limits that targets and CLI flags cannot raise
export const HARD_LIMITS = {
  maxPages: 50,
  maxSubmissions: 20,
  minDelayMs: 2000,
  maxVisitsPerPage: 3
}

export const DEFAULT_LIMITS = {
  maxPages: 15,
  maxSubmissions: 10,
  delayMs: 3000,
  timeoutMs: 10 * 60 * 1000,
  consecutiveErrorLimit: 3
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const LOOPBACK = /^(localhost|127\.0\.0\.1|\[::1\])$/

// Sign-in and payment never get crawled, whatever the target says
const LOGIN_URL =
  /(^|[./-])(sign-?in|log-?in|logout|sign-?out|oidc|one-?login|account\.gov\.uk|auth(orise|enticate|orize)?|sso)([./?#-]|$)/i
const PAYMENT_URL =
  /(^|[./-])(payments?|pay|checkout|gov-?pay|card-?details)([./?#-]|$)/i

// Pages that mean the next click would complete something real
const FINAL_URL =
  /(^|\/)(check-?your-?answers|check-answers|declaration|confirm(ation)?|submit|summary|complete|checkout)([/?#-]|$)/i
const FINAL_HEADING =
  /^(check your answers|declaration|confirm and (send|submit)|review and submit|submit your|send your|now send|terms and conditions|accept and send)/i

const TRACKER_HOSTS =
  /(google-analytics|googletagmanager|doubleclick|googleadservices|hotjar|clarity\.ms|facebook\.(net|com)|fullstory|segment\.(io|com)|mixpanel|newrelic|nr-data|sentry\.io|optimizely|adobedtm|omtrdc|qualtrics|siteimprove|usabilla|tiktok)/i

const BOT_BLOCK =
  /pardon our interruption|just a moment|attention required|access denied|unusual traffic|verify (that )?you are (a )?human|are you a robot|you have been blocked|request unsuccessful|checking your browser|incapsula|security check/i

// Buttons we are willing to press. Deny words always win, even for allowed
// text, and targets can only add to the allow list.
const BUTTON_ALLOW =
  /^(start now|start|continue|next|save and continue|next question|next step)$/i
const BUTTON_DENY =
  /\b(submit|send|confirm|accept|agree|declare|declaration|pay|payment|apply|register|sign|log ?in|delete|remove|cancel|withdraw|upload|book|buy|order|create|subscribe|report|finish|complete|authori[sz]e|consent|renew|claim)\b/i

/**
 * @param {string} value
 */
function hostOf(value) {
  try {
    return new URL(value).hostname.toLowerCase()
  } catch {
    return ''
  }
}

/**
 * @param {string} url
 */
export function isLoopback(url) {
  return LOOPBACK.test(hostOf(url))
}

/**
 * Validate and normalise a target from the targets file. Throws on anything
 * that would make a run unsafe, so a bad entry is skipped rather than guessed.
 *
 * @param {Record<string, any>} raw
 * @param {{ allowSubmit?: boolean }} [options]
 */
export function validateTarget(raw, { allowSubmit = false } = {}) {
  if (!raw || typeof raw !== 'object') throw new TypeError('Target must be an object')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(raw.id || '')) {
    throw new TypeError('Target id must be a lowercase slug')
  }

  let start
  try {
    start = new URL(raw.startUrl)
  } catch {
    throw new TypeError(`${raw.id}: startUrl is not a valid URL`)
  }
  const loopback = isLoopback(raw.startUrl)
  if (start.protocol !== 'https:' && !(loopback && start.protocol === 'http:')) {
    throw new TypeError(`${raw.id}: startUrl must be https`)
  }

  const mode = raw.mode ?? 'observe'
  if (!MODES.includes(mode)) throw new RangeError(`${raw.id}: unknown mode "${mode}"`)

  if (mode !== 'observe') {
    if (!allowSubmit) {
      throw new Error(
        `${raw.id}: mode "${mode}" submits forms and needs the --allow-submit flag`
      )
    }
    if (typeof raw.permission !== 'string' || raw.permission.trim().length < 20) {
      throw new Error(
        `${raw.id}: mode "${mode}" needs a "permission" note (at least 20 characters) ` +
          'recording why testing this service is acceptable'
      )
    }
  }

  const allowedHosts = (raw.allowedHosts ?? [start.hostname]).map((h) => h.toLowerCase())
  if (allowedHosts.some((h) => !h || h.includes('*'))) {
    throw new RangeError(`${raw.id}: allowedHosts cannot contain wildcards`)
  }
  if (!allowedHosts.includes(start.hostname.toLowerCase())) {
    throw new RangeError(`${raw.id}: allowedHosts must include the start URL host`)
  }

  if (LOGIN_URL.test(`${start.hostname}${start.pathname}`) || PAYMENT_URL.test(`${start.hostname}${start.pathname}`)) {
    throw new Error(`${raw.id}: start URL looks like a sign-in or payment page`)
  }

  const clamp = (value, fallback, min, max) =>
    Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback))

  let maxSubmissions = 0
  if (mode === 'empty') maxSubmissions = 2
  if (mode === 'journey') {
    maxSubmissions = clamp(
      raw.maxSubmissions,
      DEFAULT_LIMITS.maxSubmissions,
      0,
      HARD_LIMITS.maxSubmissions
    )
  }

  return {
    id: raw.id,
    name: raw.name ?? raw.id,
    startUrl: start.href,
    mode,
    permission: raw.permission ?? '',
    allowedHosts,
    // Only follow and submit within this path prefix
    scope: raw.scope ?? '/',
    maxPages: clamp(raw.maxPages, DEFAULT_LIMITS.maxPages, 1, HARD_LIMITS.maxPages),
    maxSubmissions,
    delayMs: loopback
      ? clamp(raw.delayMs, 0, 0, 60000)
      : clamp(raw.delayMs, DEFAULT_LIMITS.delayMs, HARD_LIMITS.minDelayMs, 60000),
    timeoutMs: clamp(raw.timeoutMs, DEFAULT_LIMITS.timeoutMs, 10000, 30 * 60 * 1000),
    allowContactFields: raw.allowContactFields === true,
    answers: Array.isArray(raw.answers) ? raw.answers : [],
    buttonAllow: (raw.buttonAllow ?? []).map((source) => new RegExp(`^(?:${source})$`, 'i')),
    notes: raw.notes ?? ''
  }
}

/**
 * Whether a URL is inside a target's hosts and path scope.
 *
 * @param {string} url
 * @param {{ allowedHosts: string[], scope: string }} target
 */
export function inScope(url, target) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  return (
    target.allowedHosts.includes(parsed.hostname.toLowerCase()) &&
    parsed.pathname.startsWith(target.scope)
  )
}

/**
 * @param {string} url
 * @returns {'login' | 'payment' | 'final-step' | undefined}
 */
export function classifyUrl(url) {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return undefined
  }
  const target = `${parsed.hostname}${parsed.pathname}`
  if (LOGIN_URL.test(target)) return 'login'
  if (PAYMENT_URL.test(target)) return 'payment'
  if (FINAL_URL.test(parsed.pathname)) return 'final-step'
  return undefined
}

/**
 * Decide whether a button may be pressed.
 *
 * @param {string} text
 * @param {RegExp[]} [extraAllowed]
 * @returns {{ click: boolean, reason?: string }}
 */
export function classifyButton(text, extraAllowed = []) {
  const label = text.replace(/\s+/g, ' ').trim()
  if (!label) return { click: false, reason: 'unlabelled-button' }
  if (BUTTON_DENY.test(label)) return { click: false, reason: `denied-button: ${label}` }
  if (BUTTON_ALLOW.test(label) || extraAllowed.some((re) => re.test(label))) {
    return { click: true }
  }
  return { click: false, reason: `unrecognised-button: ${label}` }
}

/**
 * Work out whether the crawler must stop on a page, from facts collected in
 * the browser. The page is still recorded; it just is not progressed.
 *
 * @param {{
 *   url: string,
 *   title?: string,
 *   h1?: string,
 *   hasPassword?: boolean,
 *   hasCaptcha?: boolean,
 *   hasCardField?: boolean,
 *   hasFileInput?: boolean,
 *   hasSummaryList?: boolean
 * }} facts
 * @returns {string | undefined}
 */
export function stopReason(facts) {
  // A service telling bots to go away is respected, never worked around
  if (BOT_BLOCK.test(`${facts.title ?? ''} ${facts.h1 ?? ''}`)) return 'bot-protection'
  const byUrl = classifyUrl(facts.url)
  if (byUrl === 'login' || facts.hasPassword) return 'login'
  if (facts.hasCaptcha) return 'captcha'
  if (byUrl === 'payment' || facts.hasCardField) return 'payment'
  if (byUrl === 'final-step') return 'final-step'
  if (facts.h1 && FINAL_HEADING.test(facts.h1.trim())) return 'final-step'
  if (facts.hasSummaryList && /check|review|confirm/i.test(facts.h1 ?? '')) {
    return 'final-step'
  }
  if (facts.hasFileInput) return 'file-upload'
  return undefined
}

/**
 * Decide whether to let a browser request through. This is the last line of
 * defence: whatever the driver tries, unapproved writes never leave.
 *
 * @param {{ method: string, url: string, resourceType: string, isNavigation: boolean }} request
 * @param {{ allowedHosts: string[], scope: string }} target
 * @param {{ armed: boolean }} gate - Set by the driver just before an approved click
 * @returns {{ allow: boolean, reason: string }}
 */
export function decideRequest(request, target, gate) {
  let parsed
  try {
    parsed = new URL(request.url)
  } catch {
    return { allow: false, reason: 'invalid-url' }
  }
  if (['data:', 'about:', 'blob:'].includes(parsed.protocol)) {
    return { allow: true, reason: 'local-scheme' }
  }
  if (parsed.protocol !== 'https:' && !(isLoopback(request.url) && parsed.protocol === 'http:')) {
    return { allow: false, reason: 'insecure-or-unsupported-scheme' }
  }

  const host = parsed.hostname.toLowerCase()
  const hostAndPath = `${host}${parsed.pathname}`
  const hostAllowed = target.allowedHosts.includes(host)
  const method = request.method.toUpperCase()
  const isDocument = request.isNavigation && request.resourceType === 'document'

  if (request.resourceType === 'ping') return { allow: false, reason: 'beacon' }
  if (TRACKER_HOSTS.test(hostAndPath)) return { allow: false, reason: 'tracker' }

  if (!SAFE_METHODS.has(method)) {
    if (!hostAllowed) return { allow: false, reason: 'write-to-other-host' }
    if (!isDocument) return { allow: false, reason: 'background-write' }
    if (!gate.armed) return { allow: false, reason: 'unapproved-write' }
    if (LOGIN_URL.test(hostAndPath) || PAYMENT_URL.test(hostAndPath)) {
      return { allow: false, reason: 'write-to-login-or-payment' }
    }
    return { allow: true, reason: 'approved-write' }
  }

  if (isDocument) {
    if (!hostAllowed) return { allow: false, reason: 'navigation-off-host' }
    if (LOGIN_URL.test(hostAndPath)) return { allow: false, reason: 'login' }
    if (PAYMENT_URL.test(hostAndPath)) return { allow: false, reason: 'payment' }
    return { allow: true, reason: 'navigation' }
  }

  // Subresources (CSS, JS, images, fonts) can come from CDNs
  return { allow: true, reason: 'subresource' }
}

/**
 * Parse robots.txt for one user agent, falling back to the `*` group.
 *
 * @param {string} text
 * @param {string} agentToken - For example "community-component-audit"
 */
export function parseRobots(text, agentToken) {
  const groups = []
  let current
  let lastWasAgent = false

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim()
    const separator = line.indexOf(':')
    if (separator === -1) continue
    const field = line.slice(0, separator).trim().toLowerCase()
    const value = line.slice(separator + 1).trim()

    if (field === 'user-agent') {
      if (!lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: undefined }
        groups.push(current)
      }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
      continue
    }
    lastWasAgent = false
    if (!current) continue
    if (field === 'allow' || field === 'disallow') {
      if (value) current.rules.push({ allow: field === 'allow', path: value })
    } else if (field === 'crawl-delay' && Number.isFinite(Number(value))) {
      current.crawlDelay = Number(value)
    }
  }

  const token = agentToken.toLowerCase()
  return (
    groups.find((g) => g.agents.some((agent) => agent !== '*' && token.includes(agent))) ??
    groups.find((g) => g.agents.includes('*')) ?? { agents: [], rules: [], crawlDelay: undefined }
  )
}

/**
 * Longest matching rule wins; allow wins ties. Supports `*` and `$`.
 *
 * @param {{ rules: { allow: boolean, path: string }[] }} robots
 * @param {string} pathAndQuery
 */
export function robotsAllows(robots, pathAndQuery) {
  let best
  for (const rule of robots.rules) {
    const pattern = new RegExp(
      `^${rule.path
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')
        .replace(/\\\$$/, '$')}`
    )
    if (!pattern.test(pathAndQuery)) continue
    if (
      !best ||
      rule.path.length > best.path.length ||
      (rule.path.length === best.path.length && rule.allow)
    ) {
      best = rule
    }
  }
  return best ? best.allow : true
}

/**
 * Spaces out requests to each host, with jitter, and honours Crawl-delay.
 */
export class Throttle {
  /**
   * @param {number} delayMs
   * @param {{ now?: () => number, sleep?: (ms: number) => Promise<void>, random?: () => number }} [clock]
   */
  constructor(delayMs, clock = {}) {
    this.delayMs = delayMs
    this.now = clock.now ?? Date.now
    this.sleep = clock.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
    this.random = clock.random ?? Math.random
    this.last = new Map()
  }

  /**
   * @param {string} host
   * @param {number} [minimumMs] - For example robots.txt Crawl-delay
   */
  async wait(host, minimumMs = 0) {
    const base = Math.max(this.delayMs, minimumMs)
    const gap = base + Math.round(base * 0.3 * this.random())
    const last = this.last.get(host)
    if (last !== undefined) {
      const remaining = last + gap - this.now()
      if (remaining > 0) await this.sleep(remaining)
    }
    this.last.set(host, this.now())
  }
}

/**
 * Page and submission budgets for one service, plus a circuit breaker that
 * trips on repeated errors or rate limiting.
 */
export class Budget {
  /**
   * @param {{ maxPages: number, maxSubmissions: number, consecutiveErrorLimit?: number }} limits
   */
  constructor(limits) {
    this.maxPages = limits.maxPages
    this.maxSubmissions = limits.maxSubmissions
    this.consecutiveErrorLimit =
      limits.consecutiveErrorLimit ?? DEFAULT_LIMITS.consecutiveErrorLimit
    this.pages = 0
    this.submissions = 0
    this.consecutiveErrors = 0
    /** @type {string | undefined} */
    this.tripped = undefined
  }

  canVisit() {
    return !this.tripped && this.pages < this.maxPages
  }

  canSubmit() {
    return !this.tripped && this.submissions < this.maxSubmissions
  }

  recordPage() {
    this.pages += 1
  }

  recordSubmission() {
    this.submissions += 1
  }

  /**
   * Record a response status. A 429 trips the breaker immediately.
   *
   * @param {number} status
   * @returns {string | undefined} The reason, if the breaker has tripped
   */
  recordStatus(status) {
    if (status === 429) {
      this.tripped = 'rate-limited'
    } else if (status === 403 || status >= 500) {
      this.consecutiveErrors += 1
      if (this.consecutiveErrors >= this.consecutiveErrorLimit) {
        this.tripped = `repeated-errors (${status})`
      }
    } else {
      this.consecutiveErrors = 0
    }
    return this.tripped
  }
}

/**
 * Counts visits to each page, keyed by path and heading, to spot loops.
 */
export class LoopDetector {
  /**
   * @param {number} limit
   */
  constructor(limit = HARD_LIMITS.maxVisitsPerPage) {
    this.limit = limit
    this.seen = new Map()
  }

  /**
   * @param {string} url
   * @param {string} [heading]
   * @returns {boolean} True when this page has been seen too often
   */
  record(url, heading = '') {
    const key = `${new URL(url).pathname}|${heading}`
    const count = (this.seen.get(key) ?? 0) + 1
    this.seen.set(key, count)
    return count > this.limit
  }
}

/**
 * Turn a plain list of URLs (one per line, `#` comments allowed) into
 * observe-only targets. A list can never opt in to submitting forms.
 *
 * @param {string} text
 * @returns {{ id: string, name: string, startUrl: string, mode: 'observe', maxPages: number }[]}
 */
export function targetsFromUrls(text) {
  const targets = []
  const seenUrls = new Set()
  const ids = new Map()

  for (const line of text.split(/\r?\n/)) {
    const url = line.replace(/#.*$/, '').trim()
    if (!url || seenUrls.has(url)) continue
    seenUrls.add(url)

    let parsed
    try {
      parsed = new URL(url)
    } catch {
      targets.push({ id: '', name: url, startUrl: url, mode: 'observe', maxPages: 3 })
      continue
    }
    const base = `${parsed.hostname}${parsed.pathname}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
    const count = ids.get(base) ?? 0
    ids.set(base, count + 1)
    targets.push({
      id: count ? `${base}-${count + 1}` : base,
      name: url,
      startUrl: url,
      mode: 'observe',
      maxPages: 3
    })
  }
  return targets
}
