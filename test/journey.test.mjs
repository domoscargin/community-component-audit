import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, describe, it } from 'node:test'

import { answerFor } from '../lib/journey/answers.mjs'
import { findStatementLinks, parseStatement } from '../lib/journey/accessibility.mjs'
import { buildDetectionIndex, detectComponents, discoverSignals } from '../lib/journey/detect.mjs'
import { probes } from '../lib/journey/probes.mjs'
import { buildJourneyReport } from '../lib/journey/report.mjs'
import { crawlTarget, planStep } from '../lib/journey/crawl.mjs'
import {
  Budget,
  LoopDetector,
  Throttle,
  classifyButton,
  decideRequest,
  parseRobots,
  robotsAllows,
  stopReason,
  targetsFromUrls,
  validateTarget
} from '../lib/journey/safety.mjs'

const target = { allowedHosts: ['service.gov.uk'], scope: '/' }

describe('journey safety: targets', () => {
  const base = { id: 'svc', startUrl: 'https://service.gov.uk/start' }

  it('defaults to observe mode with no submissions', () => {
    const valid = validateTarget(base)
    assert.equal(valid.mode, 'observe')
    assert.equal(valid.maxSubmissions, 0)
  })

  it('refuses to submit without the flag and a permission note', () => {
    const journey = { ...base, mode: 'journey' }
    assert.throws(() => validateTarget(journey), /--allow-submit/)
    assert.throws(() => validateTarget(journey, { allowSubmit: true }), /permission/)
    const ok = validateTarget(
      { ...journey, permission: 'Service team agreed by email on 1 March' },
      { allowSubmit: true }
    )
    assert.equal(ok.mode, 'journey')
  })

  it('builds observe-only targets from a URL list, skipping comments and duplicates', () => {
    const list = targetsFromUrls(
      [
        '# services',
        'https://a.service.gov.uk/start',
        'https://a.service.gov.uk/start',
        'https://a.service.gov.uk/start?x=1  # same path, different query',
        '',
        'https://b.service.gov.uk/'
      ].join('\n')
    )
    assert.deepEqual(
      list.map((t) => [t.id, t.mode]),
      [
        ['a-service-gov-uk-start', 'observe'],
        ['a-service-gov-uk-start-2', 'observe'],
        ['b-service-gov-uk', 'observe']
      ]
    )
    assert.ok(list.every((t) => validateTarget(t).maxSubmissions === 0))
  })

  it('clamps limits and enforces a minimum delay on real hosts', () => {
    const valid = validateTarget({ ...base, maxPages: 9999, delayMs: 1 })
    assert.equal(valid.maxPages, 50)
    assert.equal(valid.delayMs, 2000)
  })

  it('rejects insecure, wildcard and login start URLs', () => {
    assert.throws(() => validateTarget({ ...base, startUrl: 'http://service.gov.uk/' }), /https/)
    assert.throws(() => validateTarget({ ...base, allowedHosts: ['*.gov.uk'] }), /wildcard/)
    assert.throws(
      () => validateTarget({ ...base, startUrl: 'https://service.gov.uk/sign-in' }),
      /sign-in or payment/
    )
  })
})

describe('journey safety: actions', () => {
  it('only presses recognised buttons and lets deny words win', () => {
    assert.equal(classifyButton('Continue').click, true)
    assert.equal(classifyButton('Save and continue').click, true)
    assert.equal(classifyButton('Accept and send').click, false)
    assert.equal(classifyButton('Submit application').click, false)
    assert.equal(classifyButton('Pay now').click, false)
    assert.equal(classifyButton('Add another').click, false)
    assert.equal(classifyButton('Look up').click, false)
    // A target can allow extra text, but not a denied word
    assert.equal(classifyButton('Find address', [/^find address$/i]).click, true)
    assert.equal(classifyButton('Send code', [/^send code$/i]).click, false)
  })

  it('stops on sign-in, payment, captcha and final pages', () => {
    assert.equal(stopReason({ url: 'https://s.gov.uk/x', hasPassword: true }), 'login')
    assert.equal(stopReason({ url: 'https://s.gov.uk/sign-in' }), 'login')
    assert.equal(stopReason({ url: 'https://s.gov.uk/x', hasCaptcha: true }), 'captcha')
    assert.equal(stopReason({ url: 'https://s.gov.uk/', title: 'Just a moment...' }), 'bot-protection')
    assert.equal(stopReason({ url: 'https://s.gov.uk/', h1: 'Pardon Our Interruption' }), 'bot-protection')
    assert.equal(stopReason({ url: 'https://s.gov.uk/x', hasCardField: true }), 'payment')
    assert.equal(stopReason({ url: 'https://s.gov.uk/check-your-answers' }), 'final-step')
    assert.equal(
      stopReason({ url: 'https://s.gov.uk/x', h1: 'Declaration' }),
      'final-step'
    )
    assert.equal(
      stopReason({ url: 'https://s.gov.uk/x', h1: 'Review your details', hasSummaryList: true }),
      'final-step'
    )
    assert.equal(stopReason({ url: 'https://s.gov.uk/apply-for-a-thing', h1: 'Start' }), undefined)
  })

  it('does not plan to submit in observe mode, or to a final-step action', () => {
    const form = {
      id: '1',
      method: 'post',
      action: 'https://service.gov.uk/name',
      inMain: true,
      controls: [],
      buttons: [{ auditId: '2', text: 'Continue', secondary: false }]
    }
    const facts = { forms: [form], startLinks: [], hasErrorSummary: false, hasMain: true }
    const run = (overrides, state = {}) =>
      planStep(
        facts,
        { ...target, mode: 'journey', buttonAllow: [], ...overrides },
        { budget: new Budget({ maxPages: 5, maxSubmissions: 5 }), afterSubmit: false, ...state }
      )

    assert.equal(run({ mode: 'observe' }).reason, 'observe-only')
    const startLink = { auditId: '9', text: 'Start now', href: 'https://service.gov.uk/start/y' }
    const furniture = planStep(
      { ...facts, forms: [{ ...form, inMain: false }], startLinks: [startLink] },
      { ...target, mode: 'observe', buttonAllow: [] },
      { budget: new Budget({ maxPages: 5, maxSubmissions: 5 }), afterSubmit: false }
    )
    assert.equal(furniture.type, 'link')
    assert.equal(run({}).type, 'submit')
    assert.equal(
      planStep(
        { ...facts, forms: [{ ...form, action: 'https://service.gov.uk/submit' }] },
        { ...target, mode: 'journey', buttonAllow: [] },
        { budget: new Budget({ maxPages: 5, maxSubmissions: 5 }), afterSubmit: false }
      ).reason,
      'form-action-final-step'
    )
    assert.equal(
      run({}, { budget: new Budget({ maxPages: 5, maxSubmissions: 0 }) }).reason,
      'submission-budget'
    )
  })
})

describe('journey safety: request guard', () => {
  const request = (overrides) => ({
    method: 'GET',
    url: 'https://service.gov.uk/page',
    resourceType: 'document',
    isNavigation: true,
    ...overrides
  })

  it('blocks writes unless the gate is armed for a document navigation', () => {
    const post = request({ method: 'POST' })
    assert.equal(decideRequest(post, target, { armed: false }).reason, 'unapproved-write')
    assert.equal(decideRequest(post, target, { armed: true }).allow, true)
    const xhr = request({ method: 'POST', resourceType: 'fetch', isNavigation: false })
    assert.equal(decideRequest(xhr, target, { armed: true }).reason, 'background-write')
    const other = request({ method: 'POST', url: 'https://other.example/x' })
    assert.equal(decideRequest(other, target, { armed: true }).reason, 'write-to-other-host')
  })

  it('blocks off-host navigation, sign-in, trackers and beacons but allows CDN assets', () => {
    const gate = { armed: false }
    assert.equal(decideRequest(request({ url: 'https://elsewhere.com/' }), target, gate).allow, false)
    assert.equal(
      decideRequest(request({ url: 'https://service.gov.uk/sign-in' }), target, gate).reason,
      'login'
    )
    assert.equal(
      decideRequest(
        request({ url: 'https://www.google-analytics.com/collect', resourceType: 'script', isNavigation: false }),
        target,
        gate
      ).reason,
      'tracker'
    )
    assert.equal(
      decideRequest(request({ resourceType: 'ping', isNavigation: false }), target, gate).reason,
      'beacon'
    )
    assert.equal(
      decideRequest(
        request({ url: 'https://assets.example/app.css', resourceType: 'stylesheet', isNavigation: false }),
        target,
        gate
      ).allow,
      true
    )
  })
})

describe('journey safety: politeness', () => {
  it('parses robots.txt with agent groups, wildcards and crawl-delay', () => {
    const robots = parseRobots(
      [
        'User-agent: *',
        'Disallow: /private',
        'Allow: /private/open',
        'Disallow: /*.pdf$',
        'Crawl-delay: 7',
        '',
        'User-agent: badbot',
        'Disallow: /'
      ].join('\n'),
      'community-component-audit-journey'
    )
    assert.equal(robots.crawlDelay, 7)
    assert.equal(robotsAllows(robots, '/start'), true)
    assert.equal(robotsAllows(robots, '/private/x'), false)
    assert.equal(robotsAllows(robots, '/private/open/x'), true)
    assert.equal(robotsAllows(robots, '/a/file.pdf'), false)
    const blocked = parseRobots('User-agent: *\nDisallow: /', 'x')
    assert.equal(robotsAllows(blocked, '/anything'), false)
  })

  it('spaces out requests per host with jitter', async () => {
    let now = 1000
    const sleeps = []
    const throttle = new Throttle(3000, {
      now: () => now,
      sleep: async (ms) => {
        sleeps.push(ms)
        now += ms
      },
      random: () => 0
    })
    await throttle.wait('a')
    await throttle.wait('a')
    await throttle.wait('b')
    await throttle.wait('a', 10000)
    assert.deepEqual(sleeps, [3000, 10000])
  })

  it('trips the circuit breaker on rate limiting and repeated errors', () => {
    const limited = new Budget({ maxPages: 5, maxSubmissions: 1 })
    assert.equal(limited.recordStatus(429), 'rate-limited')
    assert.equal(limited.canVisit(), false)

    const failing = new Budget({ maxPages: 5, maxSubmissions: 1 })
    failing.recordStatus(500)
    failing.recordStatus(200)
    failing.recordStatus(503)
    failing.recordStatus(403)
    assert.equal(failing.canVisit(), true)
    assert.match(failing.recordStatus(500), /repeated-errors/)
  })

  it('flags a page seen too many times', () => {
    const loops = new LoopDetector(2)
    assert.equal(loops.record('https://s.gov.uk/q', 'Question'), false)
    assert.equal(loops.record('https://s.gov.uk/q', 'Question'), false)
    assert.equal(loops.record('https://s.gov.uk/q', 'Question'), true)
  })
})

describe('journey answers', () => {
  const text = (overrides) => ({ kind: 'text', type: 'text', required: true, ...overrides })

  it('never fills passwords, files or payment fields', () => {
    assert.equal(answerFor(text({ type: 'password' })).reason, 'login')
    assert.equal(answerFor(text({ type: 'file' })).reason, 'file-upload')
    assert.equal(answerFor(text({ autocomplete: 'cc-number' })).reason, 'payment')
    assert.equal(answerFor(text({ label: 'Sort code' })).reason, 'payment')
  })

  it('stops at required contact details unless the target allows them', () => {
    const email = text({ type: 'email', label: 'Email address' })
    assert.equal(answerFor(email).reason, 'needs-contact-details')
    assert.equal(answerFor({ ...email, required: false }).action, 'skip')
    assert.equal(answerFor(email, { allowContactFields: true }).value, 'component-audit@example.com')
    assert.equal(answerFor(text({ type: 'tel', label: 'Phone' }), { allowContactFields: true }).value, '07700 900123')
  })

  it('uses recognisably fake values and respects overrides', () => {
    assert.equal(answerFor(text({ label: 'National Insurance number' })).value, 'QQ123456C')
    assert.equal(answerFor(text({ name: 'dob-year', label: 'Year' })).value, '1990')
    assert.equal(answerFor(text({ autocomplete: 'given-name' })).value, 'Test')
    const radio = {
      kind: 'radio',
      label: 'Are you employed?',
      options: [
        { value: 'yes', label: 'Yes' },
        { value: 'no', label: 'No' }
      ]
    }
    assert.equal(answerFor(radio).value, 'yes')
    assert.equal(
      answerFor(radio, { answers: [{ match: 'employed', value: 'No' }] }).value,
      'no'
    )
  })

  it('stops at declaration checkboxes', () => {
    const checkbox = {
      kind: 'checkbox',
      label: '',
      required: true,
      options: [{ value: '1', label: 'I declare the information is correct' }]
    }
    assert.equal(answerFor(checkbox).reason, 'declaration')
  })
})

describe('journey hidden-cluster detection', () => {
  const cluster = (key, aliases, extra = {}) => ({
    key,
    name: key,
    status: 'gap',
    aliases: aliases ?? [{ key, strict: false }],
    members: [{ name: key, kind: 'component', ours: false }],
    ...extra
  })
  const index = buildDetectionIndex({
    clusters: [
      cluster('qr-code'),
      cluster('theme-toggle'),
      cluster('theme-provider'),
      cluster('map', [{ key: 'map', strict: true }]),
      cluster('postcode-lookup'),
      cluster('accessibility-statement'),
      cluster('time-input', [
        { key: 'time-input', strict: false },
        { key: 'time-picker', strict: false }
      ])
    ]
  })
  const keys = (html) => detectComponents(html, index).components.map((c) => `${c.key}:${c.confidence}`)

  it('matches unprefixed names, ids and custom elements without any design system prefix', () => {
    assert.deepEqual(keys('<div class="qr-code"></div>'), ['qr-code:name'])
    assert.deepEqual(keys('<div id="timePicker"></div>'), ['time-input:name'])
    assert.deepEqual(keys('<qr-code></qr-code>'), ['qr-code:name'])
    assert.deepEqual(keys('<div data-module="app-qr-code"></div>'), ['qr-code:name'])
  })

  it('matches inside longer names only for non-strict aliases', () => {
    assert.deepEqual(keys('<div class="checkout-postcode-lookup-panel"></div>'), [
      'postcode-lookup:partial'
    ])
    assert.deepEqual(keys('<div class="map"></div>'), ['map:name'])
    assert.deepEqual(keys('<div class="map-legend site-map-wrapper"></div>'), [])
    // BEM elements and modifiers belong to their block
    assert.deepEqual(keys('<div class="qr-code__image qr-code--large"></div>'), ['qr-code:name'])
  })

  it('does not treat govuk- layout and typography classes as community components', () => {
    const withMap = buildDetectionIndex({
      clusters: [
        cluster('grid-row'),
        cluster('body'),
        {
          key: 'button',
          name: 'button',
          status: 'covered',
          members: [{ prefix: 'govuk-', name: 'button', kind: 'component', ours: true }]
        }
      ]
    })
    const { components, unmatched } = detectComponents(
      '<div class="govuk-grid-row govuk-body"></div>',
      withMap
    )
    assert.deepEqual(components, [])
    assert.deepEqual(unmatched.map((u) => u.className), ['govuk-body', 'govuk-grid-row'])
  })

  it('finds components that only probes can see', () => {
    assert.deepEqual(keys('<img src="/a.png" alt="QR code to open the app">'), ['qr-code:probe'])
    assert.deepEqual(
      keys('<meta name="color-scheme" content="light dark"><button>Dark mode</button>'),
      ['theme-provider:probe', 'theme-toggle:probe']
    )
    assert.deepEqual(keys('<footer><a href="/a11y">Accessibility statement</a></footer>'), [
      'accessibility-statement:probe'
    ])
  })

  it('needs every part of an all-rules probe', () => {
    const postcode = '<input name="postcode" autocomplete="postal-code">'
    assert.deepEqual(keys(postcode), [])
    assert.deepEqual(keys(`${postcode}<button>Find address</button>`), ['postcode-lookup:probe'])
  })

  it('records signals for widgets nobody has listed', () => {
    const signals = discoverSignals(`<head><meta name="color-scheme" content="dark light"></head>
      <body><fancy-picker></fancy-picker><fancy-picker></fancy-picker>
      <div role="tablist"></div><iframe src="https://www.youtube.com/embed/x"></iframe>
      <canvas></canvas></body>`)
    assert.deepEqual(signals, {
      customElements: { 'fancy-picker': 2 },
      roles: { tablist: 1 },
      iframes: ['www.youtube.com'],
      canvas: 1,
      colorScheme: 'dark light'
    })
  })

  it('only references clusters that exist in the audit data', (t) => {
    const path = new URL('../output/clusters.json', import.meta.url)
    if (!existsSync(path)) return t.skip('output/clusters.json is not present')
    const known = new Set(JSON.parse(readFileSync(path, 'utf8')).clusters.map((c) => c.key))
    const missing = probes.flatMap((p) => p.keys).filter((key) => !known.has(key))
    assert.deepEqual(missing, [])
  })
})

describe('journey component detection', () => {
  const index = buildDetectionIndex({
    clusters: [
      {
        key: 'button',
        name: 'button',
        status: 'covered',
        members: [{ prefix: 'govuk-', name: 'button', kind: 'component', ours: true }]
      },
      {
        key: 'summary-list',
        name: 'summary list',
        status: 'covered',
        members: [{ prefix: 'govuk-', name: 'summary-list', kind: 'component', ours: true }]
      },
      {
        key: 'timeline',
        name: 'timeline',
        status: 'gap',
        members: [{ prefix: 'moj-', name: 'timeline', kind: 'component', ours: false }]
      }
    ]
  })

  it('matches block classes and data-module, ignoring BEM parts and helpers', () => {
    const html = `<main class="govuk-!-margin-top-4">
      <a class="govuk-button govuk-button--start" data-module="govuk-button">Start</a>
      <dl class="govuk-summary-list"><div class="govuk-summary-list__row"></div></dl>
      <div class="moj-timeline"><div class="moj-timeline__item"></div></div>
      <div class="app-custom-widget"></div>
    </main>`
    const { components, unmatched } = detectComponents(html, index)
    assert.deepEqual(components.map((c) => c.key), ['button', 'summary-list', 'timeline'])
    assert.equal(components[0].count, 1)
    assert.deepEqual(unmatched, [{ className: 'app-custom-widget', count: 1 }])
  })
})

describe('journey accessibility statements', () => {
  it('finds statement links, footer first', () => {
    const html = `<main><a href="/accessibility">Accessibility</a></main>
      <footer><a href="https://www.gov.uk/x/statement">Accessibility statement</a></footer>
      <a href="/other">Accessibility help</a>`
    assert.deepEqual(findStatementLinks(html, 'https://s.gov.uk/start'), [
      'https://www.gov.uk/x/statement',
      'https://s.gov.uk/accessibility'
    ])
  })

  it('reads compliance, known problems, criteria and dates', () => {
    const html = `<main><h1>Accessibility statement for Thing</h1>
      <p>This service is partially compliant with the Web Content Accessibility Guidelines version 2.2 AA standard.</p>
      <h2>Non-accessible content</h2>
      <ul><li>Error messages are unclear (WCAG 3.3.1).</li><li>Focus order is wrong (WCAG 2.4.3).</li></ul>
      <h2>How we tested</h2><p>The service was last tested on 12 May 2025. Not a problem: 4.1.2.</p></main>`
    const parsed = parseStatement(html)
    assert.equal(parsed.compliance, 'partially')
    assert.deepEqual(parsed.problems, [
      'Error messages are unclear (WCAG 3.3.1).',
      'Focus order is wrong (WCAG 2.4.3).'
    ])
    assert.deepEqual(parsed.criteria, ['2.4.3', '3.3.1', '4.1.2'])
    assert.deepEqual(parsed.dates, ['12 May 2025'])
    assert.equal(parsed.looksLikeStatement, true)
  })
})

// End to end, against a local server that records every write it receives
describe('journey crawl (local server)', () => {
  let statementHref = '/svc/accessibility'
  const page = (body, title = 'Service') => `<!doctype html><html><head><title>${title}</title></head>
    <body><header class="govuk-header"><a href="/svc/start">Service</a></header>
    <main class="govuk-main-wrapper">${body}</main>
    <footer><a href="${statementHref}">Accessibility statement</a></footer></body></html>`

  const writes = []
  const bodies = {}
  // Requests that reached the second hostname (localhost), which no target allows
  const otherHost = []
  let server
  let base
  let browser
  let skip
  let robotsText

  before(async () => {
    server = createServer((req, res) => {
      const url = new URL(req.url, 'http://x')
      const send = (status, html, headers = {}) => {
        res.writeHead(status, { 'content-type': 'text/html', ...headers })
        res.end(html)
      }
      if (url.pathname === '/robots.txt') {
        return robotsText ? send(200, robotsText) : send(404, '')
      }
      const otherOrigin = `http://localhost:${server.address().port}`
      if (req.headers.host?.startsWith('localhost')) {
        otherHost.push(`${req.method} ${url.pathname}`)
      }
      if (url.pathname === '/svc/redirect-out') {
        return send(302, '', { location: `${otherOrigin}/svc/offhost` })
      }
      if (url.pathname === '/svc/start307') {
        return send(200, page('<h1>Start</h1><a href="/svc/form307">Start now</a>'))
      }
      if (url.pathname === '/svc/form307' && req.method === 'GET') {
        return send(
          200,
          page(`<h1>Details</h1><form method="post" action="/svc/form307">
          <label for="g">First name</label><input id="g" name="given-name" autocomplete="given-name">
          <button class="govuk-button">Continue</button></form>`)
        )
      }
      if (url.pathname === '/svc/form307') {
        req.resume()
        return req.on('end', () => {
          writes.push(url.pathname)
          send(307, '', { location: `${otherOrigin}/svc/offhost` })
        })
      }
      if (url.pathname === '/svc/bot') {
        return send(200, page('<h1>Pardon Our Interruption</h1>', 'Pardon Our Interruption'))
      }
      if (url.pathname === '/svc/plain-start') {
        return send(
          200,
          page('<h1>Plain</h1><p>Some intro</p><a class="govuk-link" href="/svc/name">Start now</a>')
        )
      }
      if (url.pathname === '/svc/accessibility') {
        return send(
          200,
          page(`<h1>Accessibility statement for the test service</h1>
          <p>This service is partially compliant with the WCAG 2.2 AA standard.</p>
          <h2>Non-accessible content</h2>
          <ul><li>Some images have no text alternative. This fails WCAG 1.1.1 Non-text content.</li></ul>
          <p>This statement was prepared on 4 March 2025.</p>`)
        )
      }
      if (url.pathname === '/svc/offhost') return send(200, page('<h1>Off host</h1>'))

      if (req.method === 'POST') {
        let data = ''
        req.on('data', (chunk) => (data += chunk))
        req.on('end', () => {
          writes.push(url.pathname)
          bodies[url.pathname] = data
          if (url.pathname === '/svc/name' && !data.includes('given-name=Test')) {
            return send(
              200,
              page('<div class="govuk-error-summary"><h2>There is a problem</h2></div><h1>Your name</h1>')
            )
          }
          if (url.pathname === '/svc/name') return send(302, '', { location: '/svc/colour' })
          if (url.pathname === '/svc/colour') {
            return send(302, '', { location: '/svc/check-your-answers' })
          }
          return send(200, page('<h1>Done</h1>'))
        })
        return
      }

      if (url.pathname === '/svc/start') {
        return send(
          200,
          page('<h1>Do a thing</h1><a href="/svc/name" role="button" class="govuk-button govuk-button--start">Start now</a>')
        )
      }
      if (url.pathname === '/svc/name') {
        return send(
          200,
          page(`<h1>Your name</h1>
          <script>
            fetch('/svc/track', { method: 'POST', body: 'x' }).catch(() => {})
            navigator.sendBeacon('/svc/beacon', 'x')
          </script>
          <form method="post" action="/svc/name" novalidate>
            <div class="govuk-form-group"><label for="g">First name</label>
            <input id="g" name="given-name" autocomplete="given-name" class="govuk-input"></div>
            <button class="govuk-button">Continue</button></form>`)
        )
      }
      if (url.pathname === '/svc/colour') {
        return send(
          200,
          page(`<form method="post" action="/svc/colour"><fieldset class="govuk-fieldset">
          <legend><h1>Favourite colour</h1></legend><div class="govuk-radios">
          <input type="radio" id="r1" name="colour" value="red" class="govuk-radios__input"><label for="r1">Red</label>
          <input type="radio" id="r2" name="colour" value="blue" class="govuk-radios__input"><label for="r2">Blue</label>
          </div></fieldset><button class="govuk-button">Continue</button></form>`)
        )
      }
      if (url.pathname === '/svc/check-your-answers') {
        return send(
          200,
          page(`<h1>Check your answers</h1><dl class="govuk-summary-list"></dl>
          <form method="post" action="/svc/submit"><button class="govuk-button">Accept and send</button></form>`)
        )
      }
      return send(404, page('<h1>Not found</h1>'))
    })
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    base = `http://127.0.0.1:${server.address().port}`

    try {
      const { chromium } = await import('playwright')
      browser = await chromium.launch()
    } catch (error) {
      skip = `Chromium is not installed (${error.message.split('\n')[0]})`
    }
  })

  after(async () => {
    await browser?.close()
    server.close()
  })

  const index = buildDetectionIndex({
    clusters: [
      {
        key: 'button',
        name: 'button',
        status: 'covered',
        members: [{ prefix: 'govuk-', name: 'button', kind: 'component', ours: true }]
      },
      {
        key: 'error-summary',
        name: 'error summary',
        status: 'covered',
        members: [{ prefix: 'govuk-', name: 'error-summary', kind: 'component', ours: true }]
      }
    ]
  })

  const run = async (mode, extra = {}) => {
    writes.length = 0
    otherHost.length = 0
    const cacheDir = mkdtempSync(join(tmpdir(), 'journey-'))
    try {
      const valid = validateTarget(
        {
          id: `local-${mode}`,
          startUrl: `${base}/svc/start`,
          scope: '/svc',
          mode,
          permission: 'Local test server that records submissions',
          ...extra
        },
        { allowSubmit: true }
      )
      const result = await crawlTarget({
        browser,
        target: valid,
        index,
        userAgent: 'journey-test',
        throttle: new Throttle(0),
        totals: { pages: 0, submissions: 0, maxPages: 100, maxSubmissions: 100 },
        cacheDir,
        shouldStop: () => false,
        options: {
          screenshotDir: join(cacheDir, 'screenshots'),
          htmlDir: join(cacheDir, 'pages')
        }
      })
      const logFile = join(cacheDir, valid.id, 'requests.jsonl')
      const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : ''
      const screenshotsSaved = result.pages.map(
        (p) => Boolean(p.screenshot) && existsSync(join(cacheDir, p.screenshot))
      )
      const html = result.pages.map((p) =>
        p.html ? readFileSync(join(cacheDir, p.html), 'utf8') : ''
      )
      return { result, log, screenshotsSaved, html }
    } finally {
      rmSync(cacheDir, { recursive: true, force: true })
    }
  }

  it('observe mode sends no writes and stops at the first form', async (t) => {
    if (skip) return t.skip(skip)
    const { result, screenshotsSaved, html } = await run('observe')
    assert.deepEqual(writes, [])
    assert.deepEqual(screenshotsSaved, [true, true, true])
    assert.match(html[0], /govuk-button--start/)
    assert.equal(result.stopReason, 'observe-only')
    assert.deepEqual(
      result.pages.filter((p) => !p.kind).map((p) => p.h1),
      ['Do a thing', 'Your name']
    )
    assert.ok(result.pages[0].components.some((c) => c.key === 'button'))
  })

  it('blocks scripted background writes and beacons in every mode', async (t) => {
    if (skip) return t.skip(skip)
    const { log } = await run('observe')
    assert.ok(!writes.includes('/svc/track'))
    assert.ok(!writes.includes('/svc/beacon'))
    assert.match(log, /"reason":"(background-write|unapproved-write|beacon)"/)
  })

  it('empty mode submits one empty form and records the error summary', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('empty')
    assert.deepEqual(writes, ['/svc/name'])
    assert.equal(result.stopReason, 'empty-submitted')
    const last = result.pages.filter((p) => !p.kind).at(-1)
    assert.ok(last.components.some((c) => c.key === 'error-summary'))
  })

  it('journey mode fills dummy data but never submits the final step', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('journey')
    assert.deepEqual(writes, ['/svc/name', '/svc/colour'])
    assert.match(bodies['/svc/name'], /given-name=Test/)
    assert.match(bodies['/svc/colour'], /colour=red/)
    assert.equal(result.stopReason, 'final-step')
    assert.equal(result.pages.filter((p) => !p.kind).at(-1).h1, 'Check your answers')
    assert.ok(!writes.includes('/svc/submit'))
  })

  it('visits the accessibility statement once, even on another host', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('observe')
    assert.equal(result.accessibilityStatement.compliance, 'partially')
    assert.deepEqual(result.accessibilityStatement.criteria, ['1.1.1'])
    assert.match(result.accessibilityStatement.problems[0], /no text alternative/)
    assert.equal(result.pages.at(-1).kind, 'accessibility-statement')

    statementHref = `http://localhost:${server.address().port}/svc/accessibility`
    try {
      const other = await run('observe')
      assert.equal(other.result.accessibilityStatement.compliance, 'partially')
      // Only that one GET (plus robots.txt, which is not recorded) reached the other host
      assert.deepEqual(otherHost, ['GET /svc/accessibility'])
    } finally {
      statementHref = '/svc/accessibility'
    }
  })

  it('does not follow a redirect to a host the target does not allow', async (t) => {
    if (skip) return t.skip(skip)
    const { result, log } = await run('observe', { startUrl: `${base}/svc/redirect-out` })
    assert.match(result.stopReason, /blocked-navigation: navigation-off-host/)
    assert.deepEqual(otherHost, [])
    assert.match(log, /redirect-navigation-off-host/)
  })

  it('does not replay a POST to another host when the service answers 307', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('journey', { startUrl: `${base}/svc/start307` })
    assert.deepEqual(writes, ['/svc/form307'])
    assert.deepEqual(otherHost, [])
    assert.match(result.stopReason, /blocked-navigation/)
  })

  it('stops, without a statement visit, when a bot-protection page appears', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('observe', { startUrl: `${base}/svc/bot` })
    assert.equal(result.stopReason, 'bot-protection')
    assert.equal(result.accessibilityStatement, undefined)
    assert.equal(result.needsReview, false)
  })

  it('follows a start link that has no button styling', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('observe', { startUrl: `${base}/svc/plain-start` })
    assert.deepEqual(
      result.pages.filter((p) => !p.kind).map((p) => p.h1),
      ['Plain', 'Your name']
    )
  })

  it('skips services whose robots.txt disallows the journey', async (t) => {
    if (skip) return t.skip(skip)
    robotsText = 'User-agent: *\nDisallow: /svc'
    try {
      const { result } = await run('observe')
      assert.equal(result.stopReason, 'robots-disallowed')
      assert.equal(result.pages.length, 0)
    } finally {
      robotsText = undefined
    }
  })

  it('stops when the submission budget is used up', async (t) => {
    if (skip) return t.skip(skip)
    const { result } = await run('journey', { maxSubmissions: 1 })
    assert.deepEqual(writes, ['/svc/name'])
    assert.equal(result.stopReason, 'submission-budget')
  })
})

describe('journey report', () => {
  const page = (components, extra = {}) => ({
    n: 1,
    url: 'https://a.service.gov.uk/',
    components,
    unmatched: [],
    discovery: {},
    screenshot: 'screenshots/a/01.png',
    ...extra
  })
  const component = (key, status, confidence, evidence) => ({
    key,
    name: key,
    status,
    classes: confidence === 'probe' ? [] : [evidence],
    probes: confidence === 'probe' ? [evidence] : [],
    count: 1,
    confidence
  })
  const journey = (id, stopReason, pages, extra = {}) => ({
    id,
    startUrl: `https://${id}.service.gov.uk/`,
    stopReason,
    needsReview: false,
    pages,
    ...extra
  })

  const journeys = [
    journey('a', 'observe-only', [
      page([
        component('timeout', 'gap', 'probe', 'timeout-dialog'),
        component('session-timeout', 'gap', 'probe', 'timeout-dialog'),
        component('timer', 'gap', 'name', 'timer')
      ])
    ], {
      accessibilityStatement: {
        url: 'https://a.service.gov.uk/accessibility',
        compliance: 'partially',
        criteria: ['1.3.1', '9.9.9'],
        problems: ['Some form labels are missing, which may confuse people using screen readers. WCAG 1.3.1.', 'Email: help@example.com'],
        dates: ['1 March 2020']
      }
    }),
    // Different outcome details must group into one row
    journey('b', 'robots-unavailable: robots.txt returned 403', []),
    journey('c', 'robots-unavailable: robots.txt returned 500', [])
  ]
  const probesInData = { clusters: [{ key: 'timeout' }, { key: 'session-timeout' }, { key: 'qr-code' }] }

  it('merges clusters from one check, groups outcomes and filters statement boilerplate', () => {
    const report = buildJourneyReport(journeys, { generatedAt: '2026-11-24T00:00:00Z', clusters: probesInData })
    assert.match(report, /\| `session-timeout`<br>`timeout` \| gap \| 1 \(100%\)/)
    assert.match(report, /\| Skipped: robots\.txt could not be read \| 2 \|/)
    assert.match(report, /\| 1\.3\.1 \| Info and relationships \| 1 \|/)
    assert.doesNotMatch(report, /9\.9\.9/)
    assert.match(report, /Screen readers and assistive technology \| 1 \|/)
    assert.doesNotMatch(report, /help@example\.com/)
    assert.match(report, /more than three years ago/)
    assert.match(report, /Checked for and not seen anywhere:\*\* `qr-code`/)
  })

  it('keeps name-only matches out of the strong table', () => {
    const report = buildJourneyReport(journeys, { clusters: probesInData })
    const strong = report.split('### Weaker signals')[0]
    assert.doesNotMatch(strong, /`timer`/)
  })

  it('copes with no accessibility statements and no pages', () => {
    const report = buildJourneyReport([journey('x', 'login', [])])
    assert.match(report, /^# Service journey report/)
  })
})
