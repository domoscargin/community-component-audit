import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  extractClasses,
  invertUsage,
  searchQueries
} from '../lib/govuk-classes.mjs'

describe('extractClasses', () => {
  it('extracts class selectors and ignores pseudo-classes and attributes', () => {
    const css =
      '.govuk-button{color:#fff}.govuk-button:hover{color:#eee}.govuk-button[disabled]{opacity:.5}'
    assert.deepEqual(extractClasses(css), ['govuk-button'])
  })

  it('unescapes override classes', () => {
    const css = '.govuk-\\!-margin-0{margin:0!important}'
    assert.deepEqual(extractClasses(css), ['govuk-!-margin-0'])
  })

  it('finds classes inside media queries and ignores non-govuk classes', () => {
    const css =
      '@media print{.govuk-\\!-display-none-print{display:none}.app-card{display:block}}.govuk-body{margin:0}'
    assert.deepEqual(extractClasses(css), [
      'govuk-!-display-none-print',
      'govuk-body'
    ])
  })

  it('dedupes and sorts', () => {
    const css = '.govuk-tag{color:red}.govuk-button{color:blue}.govuk-tag{color:green}'
    assert.deepEqual(extractClasses(css), ['govuk-button', 'govuk-tag'])
  })
})

describe('searchQueries', () => {
  it('quotes the class and excludes alphagov', () => {
    const { all, markup } = searchQueries('govuk-button')
    assert.equal(all, '"govuk-button" -org:alphagov')
    assert.ok(markup.startsWith('"govuk-button" -org:alphagov'))
  })

  it('markup query excludes vendored asset languages and node_modules', () => {
    const { markup } = searchQueries('govuk-button')
    for (const exclusion of [
      '-language:css',
      '-language:scss',
      '-language:less',
      '-language:javascript',
      '-path:node_modules'
    ]) {
      assert.ok(markup.includes(exclusion), `missing ${exclusion}`)
    }
  })

  it('supports excluding other orgs', () => {
    const { all } = searchQueries('govuk-tag', {
      excludeOrgs: ['alphagov', 'hmcts']
    })
    assert.equal(all, '"govuk-tag" -org:alphagov -org:hmcts')
  })
})

describe('invertUsage', () => {
  it('builds by-repo and by-org indexes with gov-list and prototype tags', () => {
    const classes = {
      'govuk-button': { repoList: ['ministryofjustice/court-service', 'hmcts/prototype-kit'] },
      'govuk-tag': { repoList: ['ministryofjustice/court-service', 'dwp/pensions'] }
    }

    const { byRepo, byOrg } = invertUsage(classes, {
      isGovList: (repo) => repo.startsWith('ministryofjustice/'),
      isPrototype: (repo) => repo.includes('prototype')
    })

    assert.deepEqual(byRepo['ministryofjustice/court-service'], {
      org: 'ministryofjustice',
      govList: true,
      prototype: false,
      classes: ['govuk-button', 'govuk-tag']
    })
    assert.equal(byRepo['hmcts/prototype-kit'].prototype, true)
    assert.equal(byRepo['hmcts/prototype-kit'].govList, false)

    assert.equal(byOrg.ministryofjustice.repos, 1)
    assert.equal(byOrg.ministryofjustice.classCount, 2)
    assert.equal(byOrg.ministryofjustice.govListRepos, 1)
    assert.deepEqual(byOrg.hmcts.repoList, ['hmcts/prototype-kit'])
  })

  it('tolerates classes without repo lists', () => {
    const { byRepo, byOrg } = invertUsage({ 'govuk-button': { markupHits: 10 } })
    assert.deepEqual(byRepo, {})
    assert.deepEqual(byOrg, {})
  })
})
