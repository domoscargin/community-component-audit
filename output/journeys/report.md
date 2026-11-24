# Service journey report

Generated 2026-11-24 from 340 services (393 pages observed). Every request was observe-only: GET requests, start buttons and links followed, no form filled in or submitted, sign-in and payment never crawled. Screenshots are linked as `screenshots/…` and live next to this file.

## The short version

- **Coverage is thin by design.** 218 of 340 services (64%) gave at least one page; the rest were skipped (robots.txt, sign-in or bot protection). Because forms are never submitted, almost every journey stops at its first question page, so components that appear deeper (summary lists, error messages, check-your-answers) are mostly **not** seen.
- **Components not in GOV.UK Frontend that services actually build or use:** `sign-in` (39), `language-select` (29), `session-timeout` / `timeout` / `timeout-warning` (26), `modal` (8). These are the strongest signals: detected by a class or a structural check, not just a name.
- **Checked for and not seen anywhere:** `qr-code`, `theme-toggle`, `map`, `postcode-lookup`, `time-input`, `progress-bar`, `tooltip`, `switch` and 4 more. Absence here means "not on the pages we reached", not "nobody builds it".
- **Accessibility statements (158 read):** 69 partially compliant, 64 fully compliant, 10 not compliant. The most-cited failures are WCAG 1.3.1 Info and relationships, 4.1.2 Name, role, value, 1.1.1 Non-text content.
- **The most common subject in the "known problems" sections is screen readers and assistive technology** (29 statements).

## How far the crawl got

| Outcome | Services | What it means |
|---|---|---|
| Reached the first question page | 105 | Stopped there on purpose: nothing is filled in or submitted. |
| No start button or form found | 92 | Often a search page, a JavaScript app, or a page with only links. |
| Skipped: robots.txt disallows it | 46 | Respected, never worked around. |
| Skipped: robots.txt could not be read | 38 | Mostly a 403 to a plain request. Treated as "do not crawl" to be safe. |
| Start page leads to sign-in | 27 | Sign-in is never crawled. |
| Redirected to another host | 19 | Usually a sign-in or identity provider. Stopped before that page loaded. |
| Left the service | 4 | Redirected outside the allowed host or path. |
| Bot protection page | 3 | Respected, never worked around. |
| Payment page | 2 | Payment is never crawled. |
| Page failed to load | 2 | Timeouts and network errors. |
| CAPTCHA | 1 | Respected, never worked around. |
| Reached a final step | 1 | Stopped before submitting. |

Journey depth: 122 services with 0 pages, 202 services with 1 page, 15 services with 2 pages, 1 service with 3 pages (not counting accessibility statements).

## Components not in GOV.UK Frontend

Services where the component was found by a class or by a structural check (see [probes.mjs](../../lib/journey/probes.mjs)). Out of 218 services that gave a page. Examples link to the service and to the screenshot of the page where it was seen.

| Component | Cluster status | Services | Evidence | Examples |
|---|---|---|---|---|
| `accessibility-statement` | gap | 168 (77%) | `accessibility-statement-link`, `accessibility-statement`, `mu-foot-accessibilitystatement` | [access-national-travel-survey.service.gov.uk](https://access-national-travel-survey.service.gov.uk/) ([screenshot](screenshots/access-national-travel-survey-service-gov-uk/01.png))<br>[adoptionsupportfund.education.gov.uk/loginForm](https://adoptionsupportfund.education.gov.uk/loginForm) ([screenshot](screenshots/adoptionsupportfund-education-gov-uk-loginform/01.png)) |
| `sign-in` | gap | 39 (18%) | `sign-in-link`, `sign-in`, `burger-menu-sign-in-button` | [access-national-travel-survey.service.gov.uk](https://access-national-travel-survey.service.gov.uk/) ([screenshot](screenshots/access-national-travel-survey-service-gov-uk/01.png))<br>[adoptionsupportfund.education.gov.uk/loginForm](https://adoptionsupportfund.education.gov.uk/loginForm) ([screenshot](screenshots/adoptionsupportfund-education-gov-uk-loginform/01.png)) |
| `language-select` | gap | 29 (13%) | `language-toggle`, `language-select`, `sea-language-select` | [apply-for-attendance-allowance.dwp.gov.uk](https://apply-for-attendance-allowance.dwp.gov.uk/) ([screenshot](screenshots/apply-for-attendance-allowance-dwp-gov-uk/01.png))<br>[apply-for-driving-licence.service.gov.uk/provisional-licence](https://apply-for-driving-licence.service.gov.uk/provisional-licence/) ([screenshot](screenshots/apply-for-driving-licence-service-gov-uk-provisional-licence/01.png)) |
| `session-timeout`<br>`timeout`<br>`timeout-warning` | gap | 26 (12%) | `timeout-dialog`, `js-timeout-warning`, `session-timeout-warning` | [apply-for-attendance-allowance.dwp.gov.uk](https://apply-for-attendance-allowance.dwp.gov.uk/) ([screenshot](screenshots/apply-for-attendance-allowance-dwp-gov-uk/01.png))<br>[check-long-term-flood-risk.service.gov.uk](https://check-long-term-flood-risk.service.gov.uk/) ([screenshot](screenshots/check-long-term-flood-risk-service-gov-uk/01.png)) |
| `modal` | gap | 8 (4%) | `modal-dialog`, `dialog`, `alert-dialog` | [apply-armed-forces-compensation-or-war-pension.service.go...](https://apply-armed-forces-compensation-or-war-pension.service.gov.uk/) ([screenshot](screenshots/apply-armed-forces-compensation-or-war-pension-service-gov-uk/01.png))<br>[child-maintenance.service.gov.uk](https://child-maintenance.service.gov.uk/) ([screenshot](screenshots/child-maintenance-service-gov-uk/01.png)) |
| `chat` | gap | 3 (1%) | `chat-widget` | [account.hmrc.gov.uk/child-benefit/make_a_claim/recently-c...](https://account.hmrc.gov.uk/child-benefit/make_a_claim/recently-claimed-child-benefit) ([screenshot](screenshots/account-hmrc-gov-uk-child-benefit-make-a-claim-recently-claimed-child-benefit/01.png))<br>[adoptionsupportfund.education.gov.uk/loginForm](https://adoptionsupportfund.education.gov.uk/loginForm) ([screenshot](screenshots/adoptionsupportfund-education-gov-uk-loginform/01.png)) |
| `sign-out` | gap | 3 (1%) | `sign-out-link` | [use-lasting-power-of-attorney.service.gov.uk/home](https://use-lasting-power-of-attorney.service.gov.uk/home) ([screenshot](screenshots/use-lasting-power-of-attorney-service-gov-uk-home/01.png))<br>[contractsfinder.service.gov.uk](https://www.contractsfinder.service.gov.uk/) ([screenshot](screenshots/www-contractsfinder-service-gov-uk/01.png)) |
| `report-technical-issue` | partial | 2 (1%) | `hmrc-report-technical-issue` | [account.hmrc.gov.uk/child-benefit/make_a_claim/recently-c...](https://account.hmrc.gov.uk/child-benefit/make_a_claim/recently-claimed-child-benefit) ([screenshot](screenshots/account-hmrc-gov-uk-child-benefit-make-a-claim-recently-claimed-child-benefit/01.png))<br>[online.hmrc.gov.uk](https://online.hmrc.gov.uk/) ([screenshot](screenshots/online-hmrc-gov-uk/01.png)) |
| `export-button` | gap | 1 (0%) | `export-button` | [apply-for-a-standard-individual-export-licence.service.go...](https://apply-for-a-standard-individual-export-licence.service.gov.uk/) ([screenshot](screenshots/apply-for-a-standard-individual-export-licence-service-gov-uk/01.png)) |
| `search` | gap | 1 (0%) | `search`, `app-search`, `search-form` | [find-and-update.company-information.service.gov.uk](https://find-and-update.company-information.service.gov.uk/) ([screenshot](screenshots/find-and-update-company-information-service-gov-uk/01.png)) |
| `card` | gap | 1 (0%) | `gdsc-image-card`, `dfe-card` | [explore-education-statistics.service.gov.uk](https://explore-education-statistics.service.gov.uk/) ([screenshot](screenshots/explore-education-statistics-service-gov-uk/01.png)) |
| `print-link` | gap | 1 (0%) | `print-link` | [brand.design-system.service.gov.uk](https://brand.design-system.service.gov.uk/) ([screenshot](screenshots/brand-design-system-service-gov-uk/01.png)) |
| `page-header-action` | partial | 1 (0%) | `moj-page-header-actions` | [complete-deputy-report.service.gov.uk](https://complete-deputy-report.service.gov.uk/) ([screenshot](screenshots/complete-deputy-report-service-gov-uk/01.png)) |
| `share-link` | gap | 1 (0%) | `share-link` | [find-a-conformity-assessment-body.service.gov.uk](https://find-a-conformity-assessment-body.service.gov.uk/) ([screenshot](screenshots/find-a-conformity-assessment-body-service-gov-uk/01.png)) |
| `govspeak` | gap | 1 (0%) | `gem-c-govspeak` | [helpwithcourtfees.service.gov.uk](https://helpwithcourtfees.service.gov.uk/) ([screenshot](screenshots/helpwithcourtfees-service-gov-uk/01.png)) |
| `alert` | partial | 1 (0%) | `alert`, `moj-alert` | [use-lasting-power-of-attorney.service.gov.uk/home](https://use-lasting-power-of-attorney.service.gov.uk/home) ([screenshot](screenshots/use-lasting-power-of-attorney-service-gov-uk-home/01.png)) |
| `layout-for-admin` | gap | 1 (0%) | `gem-c-layout-for-admin` | [signon.publishing.service.gov.uk/users/sign_in](https://signon.publishing.service.gov.uk/users/sign_in) ([screenshot](screenshots/signon-publishing-service-gov-uk-users-sign-in/01.png)) |
| `theme-provider` | gap | 1 (0%) | `theme-support` | [signpost-cyber-incident.service.gov.uk](https://signpost-cyber-incident.service.gov.uk/) ([screenshot](screenshots/signpost-cyber-incident-service-gov-uk/01.png)) |
| `video-player`<br>`video` | gap | 1 (0%) | `embedded-video` | [valour.campaign.gov.uk](https://valour.campaign.gov.uk/) ([screenshot](screenshots/valour-campaign-gov-uk/01.png)) |

### Weaker signals: matched by name only

The class or id name matches a cluster, but nothing confirms it behaves like that component. Names on at least two services, with generic layout words removed. Treat as leads to check, not findings.

| Component | Services | Names seen |
|---|---|---|
| `cross-service-header` | 25 | `rebranded-cross-service-header`, `cross-service-header` |
| `continue-button` | 14 | `continue-button` |
| `timer` | 14 | `timer` |
| `page-heading` | 13 | `page-header`, `pagetitle`, `div-page-header` |
| `autocomplete` | 11 | `autocomplete`, `moj-autocomplete`, `accessible-autocomplete` |
| `related-navigation` | 11 | `app-related-items`, `related-content`, `defra-related-items` |
| `beta-banner` | 9 | `beta-banner-text`, `beta-banner`, `betabannerregion` |
| `hero` | 7 | `app-masthead`, `masthead`, `hero` |
| `submit-button` | 6 | `submit-button` |
| `loading-spinner` | 6 | `spinner`, `loadingspinnerdiv`, `loading` |
| `view-cooky` | 4 | `view-cookies`, `cookie-banner-view-cookies` |
| `search-button` | 4 | `search-button`, `search-buttons`, `clear-search-button` |
| `search-result` | 4 | `search-results`, `search-results-list`, `search-results-heading` |
| `send-an-email` | 4 | `email` |
| `notification-bar` | 3 | `offlinenotificationbar` |
| `menu-item` | 3 | `menu-item` |
| `rich-text` | 3 | `rich-text`, `slds-rich-text-editor` |
| `content-list` | 3 | `table-of-contents`, `content-list-item` |
| `back-to-top` | 3 | `back-to-top-link`, `back-to-top-icon`, `back-to-top` |
| `term-and-condition` | 3 | `terms-and-conditions-link`, `terms-and-conditions` |
| `call-to-action` | 2 | `calltoaction`, `newslettercalltoaction-withborder` |
| `phase-tag` | 2 | `phase-tag` |
| `field-group` | 2 | `app-field-group`, `firstname-field-group`, `lastname-field-group` |
| `footer-menu` | 2 | `menu-footer-menu` |
| `homepage` | 2 | `app-homepage`, `homepage` |

### Already in GOV.UK Frontend

Most-seen: `footer` (199), `header` (199), `button` (188), `skip-link` (171), `cookie-banner` (164), `service-navigation` (139), `phase-banner` (135), `tag` (125), `label` (106), `fieldset` (80), `radio` (64), `hint` (51).

## Other design systems in the wild

Services using another organisation's component classes. These are consumers of someone else's component, evidence of which implementations teams reach for.

| Design system | Services | Most-used classes |
|---|---|---|
| GOV.UK Publishing components | 10 | `gem-c-cookie-banner` (5), `gem-c-button` (3), `gem-c-feedback` (1), `gem-c-govspeak` (1) |
| DWP | 5 | `dwp-language-toggle` (5) |
| HMRC | 3 | `hmrc-back-link` (2), `hmrc-report-technical-issue` (2), `hmrc-service-navigation` (2), `hmrc-service-navigation-language-select` (2) |
| Department for Education | 2 | `dfe-branding` (1), `dfe-card` (1) |
| Ministry of Justice | 2 | `moj-alert` (1), `moj-page-header-actions` (1) |
| Defra | 1 | `defra-button-secondary` (1), `defra-flood-status-item` (1) |

## Accessibility statements

158 statements read, 10 skipped (robots.txt or sign-in); 50 services had no accessibility link on the pages reached. Statements are parsed with simple rules, so counts are approximate.

| Compliance stated | Statements |
|---|---|
| Fully compliant | 64 (41%) |
| Partially compliant | 69 (44%) |
| Not compliant | 10 (6%) |
| No level stated | 15 (9%) |

### Most-cited WCAG criteria

How many services' statements mention each criterion.

| Criterion | Name | Statements |
|---|---|---|
| 1.3.1 | Info and relationships | 30 |
| 4.1.2 | Name, role, value | 29 |
| 1.1.1 | Non-text content | 17 |
| 1.4.3 | Contrast (minimum) | 17 |
| 1.4.11 | Non-text contrast | 16 |
| 2.4.6 | Headings and labels | 16 |
| 2.1.1 | Keyboard | 11 |
| 3.3.2 | Labels or instructions | 11 |
| 1.4.10 | Reflow | 10 |
| 2.4.4 | Link purpose (in context) | 10 |
| 2.4.3 | Focus order | 9 |
| 2.4.1 | Bypass blocks | 8 |
| 4.1.3 | Status messages | 8 |
| 1.4.1 | Use of colour | 7 |
| 2.4.2 | Page titled | 7 |

### What the "known problems" sections talk about

Keyword match across 478 problem lines (contact details and boilerplate removed). One example each.

| Subject | Statements | Example |
|---|---|---|
| Screen readers and assistive technology | 29 | "headings are not always read out to screen reader users" ([check-duties-customs-exporting-goods.service.gov.uk](https://www.check-duties-customs-exporting-goods.service.gov.uk/info?l=accessibility)) |
| Focus | 18 | "Error validation - Focus was not managed once error validation has been triggered." ([apply-for-driving-licence.service.gov.uk/provisional-licence](https://apply-for-driving-licence.service.gov.uk/accessibility?service=DFP&locale=en)) |
| Colour contrast | 17 | "This fails WCAG 2.1 success criterion 1.4.3 (Contrast (Minimum))." ([beready.campaign.gov.uk](https://beready.campaign.gov.uk/accessibility-statement/)) |
| Headings | 16 | "Headings are incorrectly marked up in HTML. This fails WCAG success criterion 1.3.1 Information and Relationships (A)." ([my-charity-account.charitycommission.gov.uk](https://my-charity-account.charitycommission.gov.uk/accessibility-statement)) |
| Keyboard use | 15 | "Inaccessible Content - content was not accessible for users navigating with a keyboard - 2.1.1: Keyboard (Level A)" ([find-government-grants.service.gov.uk](https://find-government-grants.service.gov.uk/info/accessibility)) |
| Images and alt text | 11 | "they may contain images of text, which doesn’t meet WCAG success criterion 1.4.5 (images of text)" ([find-and-update.company-information.service.gov.uk](https://find-and-update.company-information.service.gov.uk/help/accessibility-statement)) |
| PDFs and downloadable documents | 11 | "Statutory declaration PDFs have not been marked up with tags or text descriptions – this makes it difficult for people with screen readers to use them" ([apply-gender-recognition-certificate.service.gov.uk](https://apply-gender-recognition-certificate.service.gov.uk/accessibility-statement)) |
| Error messages and validation | 9 | "While navigating with JAWS, parts of error messages are announced multiple times" ([register-trainee-teachers.service.gov.uk](https://www.register-trainee-teachers.service.gov.uk/accessibility)) |
| Links | 9 | "Some tables for checking answers contain several 'change' links which all have the same visually hidden text of 'name'. This fails WCAG 2.2 success criterion 2.4.4 (Link Purpose..." ([apply-for-a-standard-individual-export-licence.service.go...](https://apply-for-a-standard-individual-export-licence.service.gov.uk/accessibility-statement/)) |
| Radios and checkboxes | 8 | "Some of the submission questions include conditionally revealed content within radio buttons or checkboxes" ([modern-slavery-statement-registry.service.gov.uk](https://modern-slavery-statement-registry.service.gov.uk/accessibility-statement)) |
| Status messages and live regions | 7 | "Status Messages for various user actions are missing. This fails WCAG 2.2 success criterion 4.1.3 (Status Messages)." ([find-a-conformity-assessment-body.service.gov.uk](https://find-a-conformity-assessment-body.service.gov.uk/accessibility-statement)) |
| Tables | 7 | "If a table is too wide to fit on the screen, the hidden information cannot be reached with a keyboard. This fails WCAG 2.2 success criterion 2.1.1 (Keyboard)." ([check-fish-exports-certificate.service.gov.uk](https://www.gov.uk/help/accessibility-statement)) |
| Zoom, reflow and resizing | 7 | "The requirement for WCAG 1.4.10 Reflow was not met because:" ([check-long-term-flood-risk.service.gov.uk](https://check-long-term-flood-risk.service.gov.uk/accessibility-statement)) |
| Autocomplete, combobox and typeahead | 6 | "Some fields are missing autocomplete attributes. This means it may be more difficult for users to understand the purpose of these fields and complete them. This fails WCAG 2.2 s..." ([prove-eligibility-foreign-government.service.gov.uk/befor...](https://www.get-married-or-civil-partnership-abroad.service.csd.fcdo.gov.uk/help/accessibility-statement)) |

### Statements that say "not compliant"

- [apply-for-export-credit-insurance.service.gov.uk/quote/bu...](https://apply-for-export-credit-insurance.service.gov.uk/quote/buyer-country): [statement](https://apply-for-export-credit-insurance.service.gov.uk/accessibility-statement)
- [apply-for-public-appointment.service.gov.uk](https://apply-for-public-appointment.service.gov.uk/): [statement](https://apply-for-public-appointment.service.gov.uk/accessibility)
- [design-system.service.gov.uk](https://design-system.service.gov.uk/): [statement](https://design-system.service.gov.uk/accessibility-statement/)
- [find-government-grants.service.gov.uk](https://find-government-grants.service.gov.uk/): [statement](https://find-government-grants.service.gov.uk/info/accessibility)
- [get-a-quote-for-export-credit-insurance.service.gov.uk](https://get-a-quote-for-export-credit-insurance.service.gov.uk/): [statement](https://get-a-quote-for-export-credit-insurance.service.gov.uk/accessibility-statement)
- [view-health-screening-recommendations.service.gov.uk](https://view-health-screening-recommendations.service.gov.uk/): [statement](https://view-health-screening-recommendations.service.gov.uk/accessibility_statement)
- [wastecarriersregistration.service.gov.uk](https://wastecarriersregistration.service.gov.uk/): [statement](https://wastecarriersregistration.service.gov.uk/fo/pages/accessibility)
- [monitor-space-hazards.service.gov.uk](https://www.monitor-space-hazards.service.gov.uk/): [statement](https://www.monitor-space-hazards.service.gov.uk/accessibility-statement)
- [notifications.service.gov.uk](https://www.notifications.service.gov.uk/): [statement](https://www.notifications.service.gov.uk/accessibility-statement)
- [wifi.service.gov.uk](https://www.wifi.service.gov.uk/): [statement](https://www.wifi.service.gov.uk/accessibility-statement/)

### How recent are they?

Using the latest date mentioned in each statement (prepared, tested or updated): 37 within the last year, 36 one to three years ago, 29 more than three years ago.

<details><summary>Oldest statements</summary>

- 2018-09-23: [apply-for-timber-and-wood-export-certificates.service.gov.uk](https://apply-for-timber-and-wood-export-certificates.service.gov.uk/) ([statement](https://apply-for-timber-and-wood-export-certificates.service.gov.uk/Home/Accessibility))
- 2018-09-23: [view-health-screening-recommendations.service.gov.uk](https://view-health-screening-recommendations.service.gov.uk/) ([statement](https://view-health-screening-recommendations.service.gov.uk/accessibility_statement))
- 2019-11-05: [adoptionsupportfund.education.gov.uk/loginForm](https://adoptionsupportfund.education.gov.uk/loginForm) ([statement](https://adoptionsupportfund.education.gov.uk/accessibility))
- 2020-04-14: [contact.dvla.gov.uk/order-dvla-forms](https://contact.dvla.gov.uk/order-dvla-forms) ([statement](https://contact.dvla.gov.uk/accessibility_statement?locale=en))
- 2020-06-18: [report-official-development-assistance.service.gov.uk](https://report-official-development-assistance.service.gov.uk/) ([statement](https://report-official-development-assistance.service.gov.uk/pages/accessibility_statement))
- 2020-09-10: [get-information-schools.service.gov.uk](https://get-information-schools.service.gov.uk/) ([statement](https://get-information-schools.service.gov.uk/accessibility))
- 2020-09-23: [support-people-susceptible-to-radicalisation.service.gov.uk](https://www.support-people-susceptible-to-radicalisation.service.gov.uk/) ([statement](https://www.support-people-susceptible-to-radicalisation.service.gov.uk/accessibility-statement))
- 2020-10-05: [get-document-legalised.service.gov.uk/select-service](https://www.get-document-legalised.service.gov.uk/select-service) ([statement](https://www.get-document-legalised.service.gov.uk/accessibility-statement))
- 2020-10-23: [checklegalaid.service.gov.uk/start](https://checklegalaid.service.gov.uk/start?locale=en_GB) ([statement](https://checklegalaid.service.gov.uk/accessibility))
- 2020-12-11: [apply-budgeting-loan.service.gov.uk](https://www.apply-budgeting-loan.service.gov.uk/) ([statement](https://www.apply-budgeting-loan.service.gov.uk/steps/accessibility-statement))
- 2021-03-30: [manage-water-abstraction-impoundment-licence.service.gov.uk](https://manage-water-abstraction-impoundment-licence.service.gov.uk/) ([statement](https://manage-water-abstraction-impoundment-licence.service.gov.uk/accessibility))
- 2021-06-09: [manage-roadworks.service.gov.uk](https://www.manage-roadworks.service.gov.uk/) ([statement](https://www.manage-roadworks.service.gov.uk/accessibility))
- 2021-06-29: [courtfines.justice.gov.uk/courtfines/pages/preselect.do](https://courtfines.justice.gov.uk/courtfines/pages/preselect.do) ([statement](https://courtfines.justice.gov.uk/accessibility-statement))
- 2021-08-09: [contractsfinder.service.gov.uk](https://www.contractsfinder.service.gov.uk/) ([statement](https://www.contractsfinder.service.gov.uk/Home/AccessibilityStatement))
- 2021-09-01: [british-cattle-movement-guidance.service.gov.uk](https://british-cattle-movement-guidance.service.gov.uk/) ([statement](https://british-cattle-movement-guidance.service.gov.uk/accessibility-statement))

</details>

## Things nobody has listed

Signals from pages that point at widgets or tools outside the audit list.

**Embedded third-party frames** (chat, maps, video and sign-in widgets):

- `authentication.manage-emissions-reporting.service.gov.uk`: 2 services
- `account.hmrc.gov.uk`: 1 service
- `cb.8x8.com`: 1 service
- `embed-euw1.rcrsv.io`: 1 service
- `global.frcapi.com`: 1 service
- `secure.livechatinc.com`: 1 service
- `vcc-eu4-cf.8x8.com`: 1 service
- `viewer.mapme.com`: 1 service
- `www.google.com`: 1 service
- `www.youtube-nocookie.com`: 1 service

**ARIA widget roles in use:** `alert` (63), `status` (31), `combobox` (15), `dialog` (14), `listbox` (12), `alertdialog` (11), `search` (6), `menu` (2), `tab` (2), `tablist` (2), `tabpanel` (2).

**Custom elements (web components):** `<hse-language-toggle>` (2), `<uxgovuk-gov-separator>` (2), `<altcha-widget>` (1), `<app-advanced-search>` (1), `<app-combobox>` (1), `<app-cookies-prompt>` (1), `<app-error-summary>` (1), `<app-footer>` (1), `<app-header>` (1), `<app-search-root>` (1), `<app-select-destination>` (1), `<app-skip-to-main>` (1).

**Front-end frameworks spotted** (from framework elements): Angular (8), Next.js (7), Salesforce Experience Cloud (2).

**Prefixed classes shared across services that match no cluster** (candidates to add to the audit):

- `app-header`: 6 services
- `app-cookie-banner-confirmation`: 5 services
- `app-service-navigation`: 4 services
- `app-footer`: 2 services
- `app-header-logo`: 2 services
- `app-mobile-navigation-section`: 2 services
- `app-page-body`: 2 services
- `app-phase-banner`: 2 services
- `gds-analytics-main-css-css`: 2 services

## Journeys that need a human look

113 services ended somewhere the crawler could not explain (no start button, page failed, blocked redirect). Page HTML for most is in `.cache/journeys/<id>/`.

<details><summary>List</summary>

- [access-national-travel-survey.service.gov.uk](https://access-national-travel-survey.service.gov.uk/): no-next-step
- [access.service.gov.uk/accessibility](https://www.access.service.gov.uk/accessibility): no-next-step
- [analyse-school-performance.service.gov.uk](https://www.analyse-school-performance.service.gov.uk/): blocked-navigation: navigation-off-host
- [api-management.manage-apprenticeships.service.gov.uk](https://api-management.manage-apprenticeships.service.gov.uk/): no-next-step
- [apply-armed-forces-compensation-or-war-pension.service.go...](https://apply-armed-forces-compensation-or-war-pension.service.gov.uk/): no-next-step
- [apply-blue-badge.service.gov.uk](https://apply-blue-badge.service.gov.uk/): no-next-step
- [apply-for-a-creative-worker-concession.service.gov.uk](https://www.apply-for-a-creative-worker-concession.service.gov.uk/): navigation-error: link: locator.click: Timeout 10000ms exceeded.
- [apply-for-a-standard-individual-export-licence.service.go...](https://apply-for-a-standard-individual-export-licence.service.gov.uk/): no-next-step
- [apply-for-an-eta.homeoffice.gov.uk/apply/electronic-trave...](https://apply-for-an-eta.homeoffice.gov.uk/apply/electronic-travel-authorisation/easier-on-the-app): no-next-step
- [apply-for-driving-licence.service.gov.uk/service-start](https://apply-for-driving-licence.service.gov.uk/service-start?start=TYR&locale=en): no-next-step
- [apply-for-hmpps-research.service.justice.gov.uk](https://apply-for-hmpps-research.service.justice.gov.uk/): no-next-step
- [apply-for-timber-and-wood-export-certificates.service.gov.uk](https://apply-for-timber-and-wood-export-certificates.service.gov.uk/): no-next-step
- [apply-for-turing-scheme-study-abroad-funding.service.gov.uk](https://www.apply-for-turing-scheme-study-abroad-funding.service.gov.uk/): no-next-step
- [apply-licence.ozone-depleting-substances.service.gov.uk](https://apply-licence.ozone-depleting-substances.service.gov.uk/): no-next-step
- [apply-memorial-grant.service.dcms.gov.uk/s](https://apply-memorial-grant.service.dcms.gov.uk/s/): blocked-navigation: navigation-off-host
- [apply-quota.fluorinated-gas.service.gov.uk](https://apply-quota.fluorinated-gas.service.gov.uk/): no-next-step
- [apply-to-offer-homes-for-ukraine.service.gov.uk/expressio...](https://apply-to-offer-homes-for-ukraine.service.gov.uk/expression-of-interest/): blocked-navigation: navigation-off-host
- [apply-to-visit-or-stay-in-the-uk.homeoffice.gov.uk/euss](https://apply-to-visit-or-stay-in-the-uk.homeoffice.gov.uk/euss): blocked-navigation: navigation-off-host
- [applytosupply.digitalmarketplace.service.gov.uk](https://www.applytosupply.digitalmarketplace.service.gov.uk/): no-next-step
- [beready.campaign.gov.uk](https://beready.campaign.gov.uk/): no-next-step
- [biomass-suppliers-list.service.gov.uk](https://www.biomass-suppliers-list.service.gov.uk/): blocked-navigation: navigation-off-host
- [brand.design-system.service.gov.uk](https://brand.design-system.service.gov.uk/): no-next-step
- [british-cattle-movement-guidance.service.gov.uk](https://british-cattle-movement-guidance.service.gov.uk/): no-next-step
- [check-eligibility-for-gb-insulation-scheme.service.gov.uk...](https://www.check-eligibility-for-gb-insulation-scheme.service.gov.uk/start): blocked-navigation: navigation-off-host
- [check-for-flooding.service.gov.uk](https://check-for-flooding.service.gov.uk/): no-next-step
- [check-international-trade-barriers.service.gov.uk](https://www.check-international-trade-barriers.service.gov.uk/): no-next-step
- [check-mot.service.gov.uk](https://www.check-mot.service.gov.uk/): no-next-step
- [check-shared-parental-leave.service.gov.uk](https://www.check-shared-parental-leave.service.gov.uk/): no-next-step
- [checklegalaid.service.gov.uk/start](https://checklegalaid.service.gov.uk/start?locale=en_GB): no-next-step
- [civilservice.blog.gov.uk](https://civilservice.blog.gov.uk/): no-next-step
- [claim-employment-tribunals.service.gov.uk](https://www.claim-employment-tribunals.service.gov.uk/): no-next-step
- [claim-funding-for-itt-mentor-training.service.gov.uk](https://claim-funding-for-itt-mentor-training.service.gov.uk/): no-next-step
- [complete-deputy-report.service.gov.uk](https://complete-deputy-report.service.gov.uk/): no-next-step
- [consent-boiler-upgrade-scheme.service.gov.uk](https://consent-boiler-upgrade-scheme.service.gov.uk/): no-next-step
- [contact-building-safety-regulator.service.gov.uk](https://www.contact-building-safety-regulator.service.gov.uk/): no-next-step
- [contact-dvsa.service.gov.uk/topic](https://contact-dvsa.service.gov.uk/topic/): no-next-step
- [contact.dvla.gov.uk/order-dvla-forms](https://contact.dvla.gov.uk/order-dvla-forms): no-next-step
- [contact.service.cabinetoffice.gov.uk/start-now](https://contact.service.cabinetoffice.gov.uk/start-now): blocked-navigation: unapproved-write
- [contact.service.csd.fcdo.gov.uk/home](https://www.contact.service.csd.fcdo.gov.uk/home): no-next-step
- [content-api.publishing.service.gov.uk](https://content-api.publishing.service.gov.uk/): no-next-step
- [contractsfinder.service.gov.uk](https://www.contractsfinder.service.gov.uk/): no-next-step
- [court-tribunal-hearings.service.gov.uk](https://www.court-tribunal-hearings.service.gov.uk/): blocked-navigation: robots
- [create-energy-label.service.gov.uk](https://create-energy-label.service.gov.uk/): blocked-navigation: insecure-or-unsupported-scheme
- [customerhelp.landregistry.gov.uk/guide-page-external](https://customerhelp.landregistry.gov.uk/guide-page-external/?stepid=2b31bc48-eb96-eb11-b1ac-002248413956): no-next-step
- [ddat-capability-framework.service.gov.uk](https://ddat-capability-framework.service.gov.uk/): blocked-navigation: navigation-off-host
- [design-system.service.gov.uk](https://design-system.service.gov.uk/): no-next-step
- [developer-specs.company-information.service.gov.uk](https://developer-specs.company-information.service.gov.uk/): no-next-step
- [developer.company-information.service.gov.uk](https://developer.company-information.service.gov.uk/): no-next-step
- [digital-identity-services-register.service.gov.uk](https://www.digital-identity-services-register.service.gov.uk/): blocked-navigation: navigation-off-host
- [ethnicity-facts-figures.service.gov.uk](https://www.ethnicity-facts-figures.service.gov.uk/): no-next-step
- [explore-education-statistics.service.gov.uk](https://explore-education-statistics.service.gov.uk/): no-next-step
- [faster-uk-entry.service.gov.uk](https://www.faster-uk-entry.service.gov.uk/): no-next-step
- [financial-benchmarking-and-insights-tool.education.gov.uk](https://financial-benchmarking-and-insights-tool.education.gov.uk/): no-next-step
- [find-a-building-control-approver.service.gov.uk/public-re...](https://www.find-a-building-control-approver.service.gov.uk/public-register-england): no-next-step
- [find-and-update.company-information.service.gov.uk](https://find-and-update.company-information.service.gov.uk/): no-next-step
- [find-tender.service.gov.uk](https://www.find-tender.service.gov.uk/): no-next-step
- [find-your-pensions.service.gov.uk](https://find-your-pensions.service.gov.uk/): no-next-step
- [flood-map-for-planning.service.gov.uk](https://flood-map-for-planning.service.gov.uk/): navigation-error: link: locator.click: Timeout 10000ms exceeded.
- [forms.service.gov.uk](https://www.forms.service.gov.uk/): no-next-step
- [get-flood-warnings.service.gov.uk/signup/service-selection](https://get-flood-warnings.service.gov.uk/signup/service-selection): no-next-step
- [get-help-buying-for-schools.service.gov.uk](https://www.get-help-buying-for-schools.service.gov.uk/): blocked-navigation: navigation-off-host
- [get-help-selling-goods-services-abroad.service.gov.uk](https://www.get-help-selling-goods-services-abroad.service.gov.uk/): blocked-navigation: navigation-off-host
- [get-information-schools.service.gov.uk](https://get-information-schools.service.gov.uk/): no-next-step
- [helpdesk.uksv.service.cabinetoffice.gov.uk/s](https://helpdesk.uksv.service.cabinetoffice.gov.uk/s/): no-next-step
- [hgvlevy.service.gov.uk](https://www.hgvlevy.service.gov.uk/): blocked-navigation: insecure-or-unsupported-scheme
- [idam-ui.company-information.service.gov.uk](https://idam-ui.company-information.service.gov.uk/): blocked-navigation: navigation-off-host
- [import-products-animals-food-feed.service.gov.uk](https://import-products-animals-food-feed.service.gov.uk/): no-next-step
- [judicial-reviews-app.apps.live.cloud-platform.service.jus...](https://judicial-reviews-app.apps.live.cloud-platform.service.justice.gov.uk/): no-next-step
- [manage-clean-heat-market-mechanism.service.gov.uk](https://manage-clean-heat-market-mechanism.service.gov.uk/): no-next-step
- [manage-consular-appointment.service.gov.uk/s](https://www.manage-consular-appointment.service.gov.uk/s/): no-next-step
- [manage-emissions-reporting.service.gov.uk](https://manage-emissions-reporting.service.gov.uk/): no-next-step
- [manage-energy-saving-opportunities-reporting.service.gov....](https://manage-energy-saving-opportunities-reporting.service.gov.uk/landing): no-next-step
- [manage-higher-risk-building-control.service.gov.uk](https://www.manage-higher-risk-building-control.service.gov.uk/): no-next-step
- [manage-water-abstraction-impoundment-licence.service.gov.uk](https://manage-water-abstraction-impoundment-licence.service.gov.uk/): no-next-step
- [manage-your-climate-change-agreements.service.gov.uk](https://manage-your-climate-change-agreements.service.gov.uk/): no-next-step
- [modern-slavery-statement-registry.service.gov.uk](https://modern-slavery-statement-registry.service.gov.uk/): no-next-step
- [nationalcareers.service.gov.uk](https://nationalcareers.service.gov.uk/): no-next-step
- [notifications.service.gov.uk](https://www.notifications.service.gov.uk/): no-next-step
- [passport.service.gov.uk/filter/overseas](https://www.passport.service.gov.uk/filter/overseas): blocked-navigation: navigation-off-host
- [plan-shared-parental-leave.service.gov.uk](https://www.plan-shared-parental-leave.service.gov.uk/): no-next-step
- [platforms.service.gov.uk](https://platforms.service.gov.uk/): blocked-navigation: navigation-off-host
- [product-safety-database.service.gov.uk](https://www.product-safety-database.service.gov.uk/): no-next-step
- [prototype-kit.service.gov.uk](https://prototype-kit.service.gov.uk/): no-next-step
- [register-406-beacons.service.gov.uk](https://register-406-beacons.service.gov.uk/): no-next-step
- [register-building-inspector.service.gov.uk](https://www.register-building-inspector.service.gov.uk/): no-next-step
- [register-trainee-teachers.service.gov.uk](https://www.register-trainee-teachers.service.gov.uk/): no-next-step
- [register.fluorinated-gas.service.gov.uk](https://register.fluorinated-gas.service.gov.uk/): no-next-step
- [register.service.csd.fcdo.gov.uk](https://www.register.service.csd.fcdo.gov.uk/): no-next-step
- [regulated-professions.service.gov.uk](https://www.regulated-professions.service.gov.uk/): no-next-step
- [reminders.mot-testing.service.gov.uk/begin](https://www.reminders.mot-testing.service.gov.uk/begin): no-next-step
- [report-official-development-assistance.service.gov.uk](https://report-official-development-assistance.service.gov.uk/): no-next-step
- [report.fluorinated-gas.service.gov.uk](https://report.fluorinated-gas.service.gov.uk/): no-next-step
- [report.ozone-depleting-substances.service.gov.uk](https://report.ozone-depleting-substances.service.gov.uk/): no-next-step
- [respond-employment-tribunals.service.gov.uk](https://www.respond-employment-tribunals.service.gov.uk/): no-next-step
- [send-an-sr1-medical-evidence-form.service.gov.uk/organisa...](https://www.send-an-sr1-medical-evidence-form.service.gov.uk/organisation): no-next-step
- [send-money-to-prisoner.service.gov.uk](https://send-money-to-prisoner.service.gov.uk/): no-next-step
- [shared-ownership-scheme.service.gov.uk](https://www.shared-ownership-scheme.service.gov.uk/): no-next-step
- [signpost-cyber-incident.service.gov.uk](https://signpost-cyber-incident.service.gov.uk/): no-next-step
- [skillsfunding.service.gov.uk](https://skillsfunding.service.gov.uk/): no-next-step
- [spcr.homeoffice.gov.uk](https://www.spcr.homeoffice.gov.uk/): no-next-step
- [special-tribunals.service.gov.uk](https://special-tribunals.service.gov.uk/): no-next-step
- [submit-general-aviation-report.service.gov.uk](https://www.submit-general-aviation-report.service.gov.uk/): no-next-step
- [submit-learner-data.service.gov.uk](https://submit-learner-data.service.gov.uk/): no-next-step
- [submit-mandatory-occurence-notice-report-bsr.service.gov.uk](https://www.submit-mandatory-occurence-notice-report-bsr.service.gov.uk/): no-next-step
- [support-people-susceptible-to-radicalisation.service.gov.uk](https://www.support-people-susceptible-to-radicalisation.service.gov.uk/): no-next-step
- [teaching-vacancies.service.gov.uk](https://teaching-vacancies.service.gov.uk/): no-next-step
- [tell-us-someone-died.dwp.gov.uk/death/enrich/recover](https://tell-us-someone-died.dwp.gov.uk/death/enrich/recover): blocked-navigation: navigation-off-host
- [trade-remedies.service.gov.uk](https://www.trade-remedies.service.gov.uk/): blocked-navigation: navigation-off-host
- [ukshipregister.service.mcga.gov.uk](https://ukshipregister.service.mcga.gov.uk/): no-next-step
- [use-land-property-data.service.gov.uk](https://use-land-property-data.service.gov.uk/): no-next-step
- [valour.campaign.gov.uk](https://valour.campaign.gov.uk/): no-next-step
- [view-emissions-trading-registry.service.gov.uk](https://view-emissions-trading-registry.service.gov.uk/): no-next-step
- [wifi.service.gov.uk](https://www.wifi.service.gov.uk/): no-next-step

</details>

## How to read this

- Detection is from the page HTML, in layers: a known class prefix (`class`), a name matching a cluster (`name`, weaker), a name inside a longer name (`partial`, weakest) and structural checks (`probe`). Only `class` and `probe` are treated as strong.
- "Services" counts a service once however many pages show the component.
- The sample is the list in [services.txt](../../lib/journey/services.txt), reached from its first page, so it describes those services' entry points, not everything they ship.
- Re-run detection on saved HTML with `npm run journey -- --redetect`, then rebuild this report with `npm run journey:report`.

