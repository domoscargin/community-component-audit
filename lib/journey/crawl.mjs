/**
 * Drive one service journey in a browser, within the safety policy.
 *
 * The driver only decides what to try. Every action is vetted by safety.mjs,
 * and every network request is vetted again by a route guard, so even a
 * driver bug cannot send an unapproved write.
 */

import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

import axe from 'axe-core'

import { answerFor } from './answers.mjs'
import { findStatementLinks, parseStatement } from './accessibility.mjs'
import { detectComponents, discoverSignals } from './detect.mjs'
import {
  Budget,
  LoopDetector,
  classifyButton,
  classifyUrl,
  decideRequest,
  inScope,
  isLoopback,
  parseRobots,
  robotsAllows,
  stopReason
} from './safety.mjs'

const REVIEW_REASONS =
  /^(error|validation-error|no-next-step|unrecognised-button|unlabelled-button|loop|blocked-navigation|navigation-error|form-action)/

/**
 * Runs in the page. Collects facts and tags controls with data-audit-id so
 * they can be targeted afterwards. Must be self-contained.
 */
function collectInPage() {
  const html = document.documentElement.outerHTML
  const clean = (value) => (value ?? '').replace(/\s+/g, ' ').trim()
  const visible = (el) => Boolean(el.offsetWidth || el.offsetHeight || el.getClientRects().length)
  // @ts-ignore
  window.__auditCounter = window.__auditCounter ?? 0
  const tag = (el) => {
    if (!el.dataset.auditId) {
      // @ts-ignore
      window.__auditCounter += 1
      // @ts-ignore
      el.dataset.auditId = String(window.__auditCounter)
    }
    return el.dataset.auditId
  }
  const labelOf = (el) =>
    clean(el.labels?.[0]?.textContent) || clean(el.getAttribute('aria-label'))
  const legendOf = (el) => clean(el.closest('fieldset')?.querySelector('legend')?.textContent)

  const skipped =
    'header, footer, [role=search], [class*=cookie-banner], [data-module*=cookie-banner], ' +
    '[class*=feedback], [data-module*=feedback], [class*=survey]'
  const forms = [...document.forms]
    .filter((form) => !form.closest(skipped) && !form.querySelector('input[type=search]'))
    .map((form) => {
      const controls = []
      const groups = new Map()

      for (const el of form.elements) {
        if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) continue
        const type = (el.getAttribute('type') ?? 'text').toLowerCase()
        if (['hidden', 'submit', 'button', 'image', 'reset'].includes(type)) continue
        if (el.disabled || el.readOnly || !visible(el)) continue

        const legend = legendOf(el)
        const label = labelOf(el)
        const optional = /\(optional\)/i.test(`${legend} ${label}`)

        if (type === 'radio' || type === 'checkbox') {
          const key = `${type}|${el.name}`
          let group = groups.get(key)
          if (!group) {
            group = {
              kind: type,
              type,
              name: el.name,
              label: legend || label,
              required: !optional,
              options: []
            }
            groups.set(key, group)
            controls.push(group)
          }
          group.options.push({ value: el.value, label, auditId: tag(el) })
          continue
        }

        const control = {
          kind: el.tagName === 'SELECT' ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : 'text',
          type,
          name: el.name,
          label: `${legend} ${label}`.trim(),
          autocomplete: el.getAttribute('autocomplete') ?? '',
          required: !optional,
          min: el.getAttribute('min') ?? '',
          max: el.getAttribute('max') ?? '',
          auditId: tag(el)
        }
        if (el.tagName === 'SELECT') {
          control.options = [...el.options].map((o) => ({ value: o.value, label: clean(o.textContent) }))
        }
        controls.push(control)
      }

      const buttons = [...form.querySelectorAll('button, input[type=submit]')]
        .filter((el) => (el.getAttribute('type') ?? 'submit') === 'submit')
        .map((el) => ({
          auditId: tag(el),
          text: clean(el.tagName === 'INPUT' ? el.value : el.textContent),
          secondary: /govuk-button--(secondary|warning|inverse)/.test(el.className)
        }))

      return {
        id: tag(form),
        method: (form.getAttribute('method') ?? 'get').toLowerCase(),
        action: form.action,
        inMain: Boolean(form.closest('main, [role=main]')),
        controls,
        buttons
      }
    })

  // Start buttons are not always styled govuk-button--start, so take every
  // short link inside main and let the button policy decide which to press
  const startLinks = [...document.querySelectorAll('main a[href], [role=main] a[href]')]
    .filter((a) => clean(a.textContent).length <= 40)
    .slice(0, 100)
    .map((a) => ({ auditId: tag(a), text: clean(a.textContent), href: a.href }))

  return {
    html,
    url: location.href,
    title: document.title,
    h1: clean(document.querySelector('h1')?.textContent),
    hasPassword: Boolean(document.querySelector('input[type=password]')),
    hasCaptcha: Boolean(
      document.querySelector(
        'iframe[src*=recaptcha], iframe[src*=hcaptcha], iframe[src*=turnstile], .g-recaptcha, .h-captcha, .cf-turnstile'
      )
    ),
    hasCardField: Boolean(document.querySelector('input[autocomplete^=cc-]')),
    hasFileInput: Boolean(document.querySelector('input[type=file]')),
    hasSummaryList: Boolean(document.querySelector('.govuk-summary-list')),
    hasErrorSummary: Boolean(document.querySelector('.govuk-error-summary')),
    hasMain: Boolean(document.querySelector('main, [role=main]')),
    forms,
    startLinks
  }
}

/**
 * Decide the next step from page facts. Pure, and exported for tests.
 *
 * @param {Awaited<ReturnType<typeof collectInPage>>} facts
 * @param {ReturnType<import('./safety.mjs').validateTarget>} target
 * @param {{ budget: Budget, afterSubmit: boolean }} state
 * @returns {{ type: 'end', reason: string } | { type: 'link', link: any } | { type: 'submit', form: any, button: any }}
 */
export function planStep(facts, target, { budget, afterSubmit }) {
  // Forms outside <main> are site furniture (feedback, search), never the journey
  const form = facts.forms.find(
    (f) => (f.inMain || !facts.hasMain) && f.buttons.some((b) => !b.secondary)
  )

  if (afterSubmit && target.mode === 'empty') return { type: 'end', reason: 'empty-submitted' }
  if (afterSubmit && facts.hasErrorSummary) return { type: 'end', reason: 'validation-error' }

  const links = facts.startLinks.filter(
    (l) => inScope(l.href, target) && !classifyUrl(l.href) && classifyButton(l.text, target.buttonAllow).click
  )
  // A start link is the way into the journey, even if the page also has a form
  const start = links.find((l) => /^start/i.test(l.text.trim()))
  if (start) return { type: 'link', link: start }

  if (!form) {
    return links[0] ? { type: 'link', link: links[0] } : { type: 'end', reason: 'no-next-step' }
  }

  if (target.mode === 'observe') return { type: 'end', reason: 'observe-only' }

  const button = form.buttons.find((b) => !b.secondary)
  const decision = classifyButton(button.text, target.buttonAllow)
  if (!decision.click) return { type: 'end', reason: decision.reason }

  if (!inScope(form.action, target)) return { type: 'end', reason: 'form-action-out-of-scope' }
  const actionClass = classifyUrl(form.action)
  if (actionClass) return { type: 'end', reason: `form-action-${actionClass}` }

  if (!budget.canSubmit()) return { type: 'end', reason: 'submission-budget' }
  return { type: 'submit', form, button }
}

/**
 * @param {string} url
 * @param {string} userAgent
 */
async function fetchRobots(url, userAgent) {
  const robotsUrl = new URL('/robots.txt', url).href
  try {
    const response = await fetch(robotsUrl, {
      headers: { 'user-agent': userAgent },
      signal: AbortSignal.timeout(15000)
    })
    if (response.status === 404 || response.status === 410) {
      return { robots: parseRobots('', userAgent) }
    }
    if (!response.ok) return { error: `robots.txt returned ${response.status}` }
    return { robots: parseRobots(await response.text(), userAgent) }
  } catch (error) {
    return { error: `robots.txt unavailable: ${error.message}` }
  }
}

/**
 * Apply answers to a form, in passes so conditionally revealed fields are
 * answered too.
 *
 * @returns {Promise<{ stop?: string, filled: number }>}
 */
async function fillForm(page, formId, target) {
  const handled = new Set()
  let filled = 0

  for (let pass = 0; pass < 3; pass++) {
    const facts = await collect(page)
    const form = facts.forms.find((f) => f.id === formId)
    if (!form) break

    let progress = false
    for (const control of form.controls) {
      const key = control.auditId ?? control.options?.[0]?.auditId
      if (handled.has(key)) continue
      handled.add(key)
      progress = true

      const answer = answerFor(control, target)
      if (answer.action === 'stop') return { stop: answer.reason, filled }
      if (answer.action === 'skip') continue

      if (answer.action === 'fill') {
        await page.locator(`[data-audit-id="${control.auditId}"]`).fill(answer.value, { timeout: 5000 })
      } else if (answer.action === 'select') {
        await page.locator(`[data-audit-id="${control.auditId}"]`).selectOption(answer.value, { timeout: 5000 })
      } else {
        const option = control.options.find((o) => o.value === answer.value)
        const locator = page.locator(`[data-audit-id="${option.auditId}"]`)
        try {
          await locator.check({ timeout: 3000 })
        } catch {
          await locator.evaluate((el) => el.click())
        }
      }
      filled += 1
    }
    if (!progress) break
  }
  return { filled }
}

/**
 * Reject analytics cookies so test traffic does not pollute service analytics.
 * Banners usually handle this in JavaScript; if one falls back to a form post,
 * the request guard blocks it.
 */
async function rejectCookies(page) {
  const button = page
    .locator('[class*=cookie-banner] button')
    .filter({ hasText: /reject/i })
    .first()
  try {
    if (await button.isVisible({ timeout: 500 })) {
      // Banners are forms for no-JS users. Stop that native submit so a click
      // can only reach the banner's own JavaScript, never a POST. Matching on the
      // submitter and the form action covers banners that wrap or style forms oddly.
      await page.evaluate(() => {
        document.addEventListener(
          'submit',
          (event) => {
            const form = event.target
            const inBanner =
              event.submitter?.closest('[class*=cookie-banner]') ||
              form.closest?.('[class*=cookie-banner]') ||
              /cookie/i.test(form.getAttribute?.('action') ?? '')
            if (inBanner) event.preventDefault()
          },
          true
        )
      })
      await button.click({ timeout: 2000 })
    }
  } catch {
    // The banner is optional
  }
}

/**
 * Collect page facts, retrying when the page navigates under us (client-side
 * redirects and reloads destroy the evaluation context).
 *
 * @param {import('playwright').Page} page
 */
async function collect(page) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await page.evaluate(collectInPage)
    } catch (error) {
      if (attempt >= 3 || !/context was destroyed|navigat/i.test(error.message)) throw error
      await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {})
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
    }
  }
}

/**
 * Crawl one target.
 *
 * @param {object} args
 * @param {import('playwright').Browser} args.browser
 * @param {ReturnType<import('./safety.mjs').validateTarget>} args.target
 * @param {ReturnType<import('./detect.mjs').buildDetectionIndex>} args.index
 * @param {string} args.userAgent
 * @param {import('./safety.mjs').Throttle} args.throttle
 * @param {{ pages: number, submissions: number, maxPages: number, maxSubmissions: number }} args.totals - Shared across all targets in a run
 * @param {string} args.cacheDir - Where logs and snapshots of stuck pages go
 * @param {() => boolean} args.shouldStop - Kill switch
 * @param {{ axe?: boolean, screenshotDir?: string, htmlDir?: string }} [args.options] - screenshotDir and htmlDir: save a full-page screenshot and the rendered HTML of every page there
 */
export async function crawlTarget({
  browser,
  target,
  index,
  userAgent,
  throttle,
  totals,
  cacheDir,
  shouldStop,
  options = {}
}) {
  const host = new URL(target.startUrl).hostname
  const dir = join(cacheDir, target.id)
  mkdirSync(dir, { recursive: true })
  const logFile = join(dir, 'requests.jsonl')
  const log = (entry) =>
    appendFileSync(logFile, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`)

  const result = {
    id: target.id,
    name: target.name,
    startUrl: target.startUrl,
    mode: target.mode,
    permission: target.permission || undefined,
    startedAt: new Date().toISOString(),
    userAgent,
    pages: [],
    stopReason: undefined,
    needsReview: false,
    budget: undefined
  }

  const finish = (reason) => {
    result.stopReason = reason
    result.needsReview = REVIEW_REASONS.test(reason)
    result.finishedAt = new Date().toISOString()
    return result
  }

  const { robots, error } = await fetchRobots(target.startUrl, userAgent)
  if (error) return finish(`robots-unavailable: ${error}`)
  const startUrl = new URL(target.startUrl)
  if (!robotsAllows(robots, `${startUrl.pathname}${startUrl.search}`)) {
    return finish('robots-disallowed')
  }
  const minimumDelayMs = (robots.crawlDelay ?? 0) * 1000

  const budget = new Budget(target)
  const loops = new LoopDetector()
  const gate = { armed: false }
  let lastBlocked
  // Hosts and robots rules in force; widened briefly for the accessibility statement
  let activeRobots = robots
  const extraHosts = new Set()
  const guardTarget = () => ({
    ...target,
    allowedHosts: [...target.allowedHosts, ...extraHosts]
  })

  const context = await browser.newContext({
    userAgent,
    acceptDownloads: false,
    serviceWorkers: 'block',
    permissions: [],
    locale: 'en-GB'
  })

  await context.route('**/*', async (route) => {
    const request = route.request()
    const details = {
      method: request.method(),
      url: request.url(),
      resourceType: request.resourceType(),
      isNavigation: request.isNavigationRequest()
    }
    let decision = decideRequest(details, guardTarget(), gate)
    if (decision.allow && details.isNavigation && details.method === 'GET') {
      const url = new URL(details.url)
      if (!robotsAllows(activeRobots, `${url.pathname}${url.search}`)) {
        decision = { allow: false, reason: 'robots' }
      }
    }
    // Only a blocked main-frame navigation ends the journey; a blocked tracker or
    // embedded frame does not
    const mainNavigation = details.isNavigation && request.frame().parentFrame() === null
    if (decision.reason === 'approved-write') gate.armed = false
    if (details.resourceType === 'document' || !decision.allow) {
      log({ target: target.id, ...details, ...decision })
    }
    if (!decision.allow) {
      if (mainNavigation) lastBlocked = decision.reason
      return route.abort('blockedbyclient')
    }

    if (details.resourceType !== 'document' || !details.isNavigation) return route.continue()

    // The browser follows redirects without asking us again, so vet each hop
    // here: fetch without following, check where it points, then hand the
    // redirect to the browser so the next hop is routed (and vetted) too.
    let response
    try {
      response = await route.fetch({ maxRedirects: 0, timeout: 30000 })
    } catch {
      if (mainNavigation) lastBlocked = 'fetch-failed'
      return route.abort('failed')
    }
    const location = response.status() >= 300 && response.status() < 400 && response.headers().location
    if (location) {
      const next = new URL(location, details.url).href
      const hop = decideRequest(
        { method: 'GET', url: next, resourceType: 'document', isNavigation: true },
        guardTarget(),
        { armed: false }
      )
      const nextUrl = new URL(next)
      const robotsOk = robotsAllows(activeRobots, `${nextUrl.pathname}${nextUrl.search}`)
      if (!hop.allow || !robotsOk) {
        const reason = !robotsOk ? 'robots' : hop.reason
        log({ target: target.id, redirectFrom: details.url, redirectTo: next, allow: false, reason: `redirect-${reason}` })
        if (mainNavigation) lastBlocked = classifyUrl(next) === 'login' ? 'login' : reason
        return route.abort('blockedbyclient')
      }
    }
    return route.fulfill({ response })
  })

  const page = await context.newPage()
  page.on('response', (response) => {
    const request = response.request()
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      budget.recordStatus(response.status())
    }
  })

  const deadline = Date.now() + target.timeoutMs
  const stopFileReason = () => (shouldStop() ? 'stopped-by-operator' : undefined)

  /** Run a navigation-causing action, with throttling and failure handling. */
  const act = async (label, action, waitHost = host, delayMs = minimumDelayMs) => {
    await throttle.wait(waitHost, delayMs)
    lastBlocked = undefined
    const blockedReason = () =>
      ['login', 'payment'].includes(lastBlocked) ? lastBlocked : `blocked-navigation: ${lastBlocked}`
    try {
      await action()
      await page.waitForLoadState('load', { timeout: 20000 }).catch(() => {})
      // Single-page apps and "Loading" screens render after the load event
      await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {})
      // A click that starts a blocked navigation does not throw
      return lastBlocked ? blockedReason() : undefined
    } catch (actionError) {
      if (lastBlocked) return blockedReason()
      return `navigation-error: ${label}: ${actionError.message.split('\n')[0]}`
    }
  }

  let afterSubmit = false
  let lastAction = 'start'
  let statementLinks = []

  /** Record a page: detect components and save the HTML and screenshot. */
  const record = async (facts, extra) => {
    const detected = detectComponents(facts.html, index)
    const entry = {
      n: result.pages.length + 1,
      url: facts.url,
      title: facts.title,
      h1: facts.h1,
      ...extra,
      hasErrorSummary: facts.hasErrorSummary,
      components: detected.components,
      unmatched: detected.unmatched,
      discovery: discoverSignals(facts.html)
    }
    result.pages.push(entry)

    if (options.axe) {
      try {
        await page.evaluate(axe.source)
        entry.axeViolations = await page.evaluate(async () => {
          // @ts-ignore
          const { violations } = await window.axe.run()
          return violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }))
        })
      } catch {
        entry.axeViolations = 'failed'
      }
    }
    if (options.htmlDir) {
      const file = `${String(entry.n).padStart(2, '0')}.html`
      try {
        mkdirSync(join(options.htmlDir, target.id), { recursive: true })
        writeFileSync(join(options.htmlDir, target.id, file), facts.html)
        entry.html = `${basename(options.htmlDir)}/${target.id}/${file}`
      } catch (htmlError) {
        entry.htmlError = htmlError.message.split('\n')[0]
      }
    }
    if (options.screenshotDir) {
      const file = `${String(entry.n).padStart(2, '0')}.png`
      try {
        mkdirSync(join(options.screenshotDir, target.id), { recursive: true })
        await page.screenshot({
          path: join(options.screenshotDir, target.id, file),
          fullPage: true,
          timeout: 15000
        })
        // Relative to the results file, so the output directory can be moved
        entry.screenshot = `${basename(options.screenshotDir)}/${target.id}/${file}`
      } catch (screenshotError) {
        entry.screenshotError = screenshotError.message.split('\n')[0]
      }
    }
    return entry
  }

  /**
   * One GET of the service's accessibility statement, which often lives on
   * another host (such as www.gov.uk). That host gets its own robots.txt check
   * and is allowed through the request guard for this visit only.
   */
  const visitStatement = async () => {
    const href = statementLinks.find((h) => !['login', 'payment'].includes(classifyUrl(h)))
    if (!href) return
    const next = new URL(href)
    if (next.protocol !== 'https:' && !isLoopback(href)) return

    const skip = (reason) => {
      result.accessibilityStatement = { url: href, skipped: reason }
    }
    let statementRobots = robots
    if (!target.allowedHosts.includes(next.hostname)) {
      const fetched = await fetchRobots(href, userAgent)
      if (fetched.error) return skip(fetched.error)
      statementRobots = fetched.robots
    }
    if (!robotsAllows(statementRobots, `${next.pathname}${next.search}`)) {
      return skip('robots-disallowed')
    }

    extraHosts.add(next.hostname)
    activeRobots = statementRobots
    try {
      const failure = await act(
        'accessibility-statement',
        () => page.goto(href, { timeout: 30000 }),
        next.hostname,
        (statementRobots.crawlDelay ?? 0) * 1000
      )
      if (failure) return skip(failure)
      const facts = await collect(page)
      const blocked = stopReason(facts)
      if (blocked === 'bot-protection' || blocked === 'captcha') return skip(blocked)

      const entry = await record(facts, {
        arrivedBy: 'accessibility-statement',
        kind: 'accessibility-statement'
      })
      totals.pages += 1
      result.accessibilityStatement = {
        url: facts.url,
        page: entry.n,
        ...parseStatement(facts.html)
      }
    } catch (statementError) {
      skip(`error: ${statementError.message.split('\n')[0]}`)
    } finally {
      extraHosts.clear()
      activeRobots = robots
    }
  }

  try {
    let failure = await act('start', () => page.goto(target.startUrl, { timeout: 30000 }))
    if (failure) return finish(failure)
    await rejectCookies(page)

    for (;;) {
      if (stopFileReason()) return finish(stopFileReason())
      if (budget.tripped) return finish(`circuit-breaker: ${budget.tripped}`)
      if (Date.now() > deadline) return finish('timeout')
      if (!budget.canVisit()) return finish('page-budget')
      if (totals.pages >= totals.maxPages) return finish('run-page-budget')

      const facts = await collect(page)
      budget.recordPage()
      totals.pages += 1
      if (!statementLinks.length) statementLinks = findStatementLinks(facts.html, facts.url)

      const entry = await record(facts, { arrivedBy: lastAction })
      const saveSnapshot = () =>
        writeFileSync(join(dir, `${String(entry.n).padStart(2, '0')}-review.html`), facts.html)

      if (loops.record(facts.url, facts.h1)) {
        saveSnapshot()
        return finish('loop')
      }
      if (!inScope(facts.url, target)) return finish('left-scope')

      const reason = stopReason(facts)
      if (reason) return finish(reason)

      const plan = planStep(facts, target, { budget, afterSubmit })
      if (plan.type === 'end') {
        const ended = finish(plan.reason)
        if (ended.needsReview) saveSnapshot()
        return ended
      }

      if (plan.type === 'link') {
        lastAction = 'start-link'
        afterSubmit = false
        log({ target: target.id, action: 'click-link', href: plan.link.href })
        failure = await act('link', () =>
          page.locator(`[data-audit-id="${plan.link.auditId}"]`).click({ timeout: 10000 })
        )
        if (failure) return finish(failure)
        continue
      }

      // Submit, filling the form first in journey mode
      if (target.mode === 'journey') {
        const filled = await fillForm(page, plan.form.id, target)
        if (filled.stop) return finish(filled.stop)
        lastAction = 'submit-filled'
      } else {
        lastAction = 'submit-empty'
      }

      budget.recordSubmission()
      totals.submissions += 1
      if (totals.submissions > totals.maxSubmissions) return finish('run-submission-budget')
      log({
        target: target.id,
        action: lastAction,
        method: plan.form.method,
        formAction: plan.form.action,
        button: plan.button.text
      })

      afterSubmit = true
      failure = await act('submit', async () => {
        // Arm the gate only for this click; the route guard disarms it on first use
        gate.armed = true
        await page.locator(`[data-audit-id="${plan.button.auditId}"]`).click({ timeout: 10000 })
      })
      gate.armed = false
      if (failure) return finish(failure)
    }
  } catch (crawlError) {
    return finish(`error: ${crawlError.message.split('\n')[0]}`)
  } finally {
    const polite = !/^(robots|bot-protection|captcha|circuit-breaker|stopped-by-operator|timeout|run-page-budget)/.test(
      result.stopReason ?? ''
    )
    if (polite && !budget.tripped && !shouldStop() && totals.pages < totals.maxPages) {
      await visitStatement()
    }
    result.budget = { pages: budget.pages, submissions: budget.submissions }
    await context.close()
  }
}

/**
 * Whether a kill-switch file exists.
 *
 * @param {string} cacheDir
 */
export function stopFileExists(cacheDir) {
  return existsSync(join(cacheDir, 'STOP'))
}
