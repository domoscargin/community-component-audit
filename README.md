# Community component audit

Finds components and patterns that UK public sector design systems have built, groups equivalent ones together, and scores them on how useful they'd be to add to (or improve in) GOV.UK Frontend.

It answers:

- what do lots of other design systems have that we don't?
- which of those does the community backlog ask for?
- which of our components have other teams rebuilt (worth comparing for improvements)?
- which components have government services built for themselves, whether or not any design system has them?
- which community implementations have lots of open issues, especially accessibility ones?

## Running it

You need Node.js 22.15 or later and a GitHub token. The script uses `GITHUB_TOKEN` if it's set, otherwise `gh auth token`.

The npm scripts run Node with `--use-system-ca` so it trusts your operating system's certificate store. This is needed on networks with a TLS-inspecting proxy (such as Zscaler), where the proxy's root certificate is only in the OS store. If you run `node audit.mjs` directly on such a network, add the flag yourself.

```sh
npm run audit
```

This writes to `output/`:

- `report.md` – ranked candidates, components built only in services, our components implemented elsewhere, unmatched backlog discussions and a list of sources
- `scores.csv` – every cluster with its score, each signal and links to every implementation, for sorting and filtering in a spreadsheet
- `clusters.json` – everything, including the matched issues and discussions

API responses are cached in `.cache/` for 30 days, so you can re-run it quickly after changing synonyms or weights. Use `--refresh` to ignore the cache or `--max-age=HOURS` to change the lifetime. The first run scans about 1,200 service repos and takes a few minutes.

### Scanning all UK government repos

`scan-gov-repos.mjs` sweeps a wider list than the audit's service scan. It scans the repos in the [xgov-opensource-repo-scraper](https://www.uk-x-gov-software-community.org.uk/xgov-opensource-repo-scraper/) data (about 14,000 non-archived repos from around 175 government organisations, refreshed daily), using the design-system-github-stats dependents list to mark repos the audit already scans and to detect prototypes.

```sh
npm run scan:gov
```

It scans the repos with the same rules as the audit's service scan (skipping archived repos and anything not pushed to since 2019), and writes to `output/`:

- `gov-repos.md` – components not matched to any design system, most-built components, and repos with the most bespoke components
- `gov-repos.csv` – every implementation with its repo, path and cluster
- `gov-repos-hits.json` – the raw hits, which `audit.mjs` merges into its service scan automatically when the file exists in the output directory (`--services-extra=FILE` to use another file)

About 14,000 repos means about 14,000 API calls, so the first full run takes a couple of hours against GitHub's 5,000-requests-an-hour limit. Trees are cached for 30 days, so an interrupted run resumes quickly. Use `--enumerate-only` to list the repos without scanning, `--only-orgs=a,b` to restrict the sweep, or `--since=DATE` to change the cutoff.

### Journey crawler

`journey-crawl.mjs` walks through public service journeys in a real browser (Playwright, Chromium) and records which audit components appear on each page. It complements the repo scans: those show what teams *ship*, this shows what users *see*, including components that only appear after interaction (error summaries, conditional reveals, autocomplete).

```sh
npx playwright install chromium          # once
cp journey-targets.example.json journey-targets.json   # then edit
npm run journey -- --plan                # validate targets, print what would happen, no network
JOURNEY_CONTACT=you@example.gov.uk npm run journey
```

For a long list of services, put one URL per line in a text file (see [services.txt](lib/journey/services.txt)) and run `npm run journey -- --urls=lib/journey/services.txt`. A URL list is always observe-only, with at most 3 pages per service. Use `--skip` and `--take` to run it in slices, as one run is capped at 500 pages.

Components are detected from the page's HTML, not by a model, in three layers, and each hit says which one found it (`confidence`):

1. **`class`**: a class (or `data-module`) with a known design system prefix, matched against the clusters in `output/clusters.json`.
2. **`name`** (and weaker **`partial`**): about 80% of clusters have no prefix at all, because they were found as files in service repos (`map`, `time-input`, `postcode-lookup`, `timeout-warning`...). So class names, ids, `data-*` values and custom element names are also compared with every cluster's name and aliases, prefix or not. Aliases marked `strict` (generic words like `map`) must match exactly; others also match inside longer names (`checkout-qr-code-panel`, a `partial` hit). `govuk-` classes that are not GOV.UK components (`govuk-grid-row`, `govuk-body`) are never name-matched.
3. **`probe`**: components with no naming signal are checked by structure, attributes or visible text, defined in [probes.mjs](lib/journey/probes.mjs): QR codes (an image with "QR code" alt text), dark mode and theme toggles, colour-scheme support, maps, video, postcode lookups, time fields, sign in/out and accessibility statement links, timeout dialogs, modals, carousels and more. A test checks every probe names a real cluster. Add a probe there for anything else you want to look for.

Prefixed classes that match nothing are listed as `unmatched`, and each page also records `discovery` signals for things nobody has listed: custom elements, ARIA widget roles, iframe hosts, canvas, video and a colour-scheme meta tag.

Because every page's HTML is saved, changing a probe or alias does not need a re-crawl: `npm run journey -- --redetect` re-runs detection and statement parsing on the saved HTML, with no browser and no requests. Detection is evidence, not proof (a `partial` hit especially); filter on `confidence` when counting.

It writes `output/journeys/<id>.json` per service and `output/journeys/index.json` (component → services and pages), which accumulates across runs. Pass `--axe` to add axe-core violation counts per page. Every page also gets a full-page screenshot, saved to `output/journeys/screenshots/<id>/NN.png` and linked from the page's `screenshot` field (`--no-screenshots` turns this off). Screenshots are git-ignored because they add up quickly. The rendered HTML of every page (after JavaScript has run) is saved to `output/journeys/pages/<id>/NN.html` and linked from the `html` field, also git-ignored (`--no-html` turns it off), so detection can be re-run offline without visiting the services again. Linked CSS and JavaScript files are not saved.

**It is safe by default, and the safeguards are not optional.** It sends real requests to real services, so:

- **Observe mode is the default.** It only makes GET requests: the start page, then the start button. Nothing is filled in or submitted.
- **Submitting is opt-in twice.** A target must set `"mode": "empty"` (submit each form empty once, to capture error states) or `"journey"` (fill dummy data and continue), include a `permission` note saying why testing that service is acceptable, and the run must pass `--allow-submit`. Targets missing either are skipped.
- **Request guard.** Every browser request goes through a route handler. Writes (POST and similar) are only allowed for a top-level form navigation to an allowed host, in the instant after an approved button click, once. Scripted `fetch` and XHR writes, beacons, analytics and tracker hosts, off-host navigation, downloads and service workers are all blocked, and each blocked request is logged.
- **It never gets to the end.** It stops at "Check your answers", declarations and confirmation pages, sign-in (including any password field or One Login/GOV.UK sign-in URL), payment, CAPTCHAs and file uploads. Only these buttons are pressed: Start now, Continue, Next, Save and continue. Anything else, and anything containing words like submit, send, confirm, accept, pay, apply, delete or declare, stops the journey. Targets can add allowed button text but cannot override the deny words.
- **Dummy data is obviously fake** (`Test Audit`, `QQ123456C`, `AA1 1AA`) and email and phone fields are never filled unless the target sets `allowContactFields`; then only reserved values (`example.com`, Ofcom's 07700 900xxx drama range) are used. A required contact field otherwise ends the journey, so no service ever receives a notification triggered by this tool.
- **Polite.** It honours `robots.txt` (including `Crawl-delay`; a service that disallows the journey is skipped), waits at least 2 seconds (default 3) plus jitter between requests, runs one page at a time, rejects analytics cookies, and identifies itself in the User-Agent using `JOURNEY_CONTACT`, which is required for anything other than localhost.
- **Budgets and breakers.** Per service: at most 50 pages, 20 submissions and a time limit; across a run: `--max-total-pages` and `--max-total-submissions`. A 429 stops the service at once, repeated 403/5xx responses trip a circuit breaker, and a page seen more than three times is treated as a loop.
- **Scope.** Each target lists its allowed hosts (no wildcards) and a path prefix; leaving them ends the journey. Redirects are checked hop by hop, so a service that redirects to another host (usually sign-in) is stopped before that page loads, not after.
- **Bot protection is respected, not worked around.** If a service answers with a challenge page ("Just a moment…", "Pardon Our Interruption", CAPTCHAs), the journey ends as `bot-protection` or `captcha`.
- **Accessibility statements.** At the end of each journey the crawler visits the service's accessibility statement with one GET (found from its footer link, and often on another host such as www.gov.uk, which gets its own `robots.txt` check). The page is recorded, screenshotted and parsed into `accessibilityStatement` in the results: the compliance level, the "Non-accessible content" items, the WCAG criteria mentioned and any dates. `index.json` summarises these across services.
- **Kill switch.** Create `.cache/journeys/STOP` or press Ctrl+C and the run ends after the current page.
- **Audit trail.** Every document request, every blocked request and every submission is logged to `.cache/journeys/<id>/requests.jsonl`.

Journeys that end somewhere unexpected (a validation error the heuristics could not clear, an unrecognised button, a loop) are flagged `needsReview`, with the page HTML saved to `.cache/journeys/<id>/` so you or an LLM can read it offline. The crawler itself makes no LLM calls and sends no page content to third parties.

Even with these safeguards, get the service team's agreement before using `empty` or `journey` mode on a live service, and prefer services that need no sign-in. It cannot follow journeys behind sign-in, and does not try to.

`npm run journey:report` turns the saved results into a readable summary at `output/journeys/report.md`: how far the crawl got, components not in GOV.UK Frontend that services use (with example services and screenshots), other design systems in use, what accessibility statements say, and widgets nobody has listed. It reads local files only, so re-run it after `--redetect`.

### Standalone discussion analytics

```sh
npm run discussions
npm run discussions -- --refresh
```

This exports **all Community backlog discussions, including closed ones**, independently of the audit. It does not change scoring or any audit outputs. Files go to `output/discussions/` by default (`--out=DIR` to change it):

- `discussion-analytics.csv` - one row per discussion, for spreadsheet scoring
- `discussion-analytics.json` - the same metrics with snapshot metadata and nested activity windows

Metrics include:

- `commentCount`: top-level comments; `replyCount`: nested replies; `responseCount`: both combined, excluding the opening post and deleted-comment placeholders. All discussion, comment and reply pages are fetched.
- `uniqueCommenters`: distinct known accounts posting responses; `participantCount`: those accounts plus the opening author. Bots and team members are included. Unknown/deleted accounts cannot be deduplicated and are excluded from participant counts; their responses still count and are reported in `unknownAuthorResponses`.
- New comments, replies and combined responses in the last **30, 90 and 365 days**, plus distinct responding participants and active UTC calendar days in each window. Windows include posts created exactly at the cutoff and exclude the opening post. Edits, votes and reactions do not count as recent responses.
- `lastResponseAt` and `daysSinceLastResponse`: the newest response's posting date and whole elapsed days since it, blank/null when there are no responses. `updatedAt` is supplied separately: it may reflect edits or administrative activity, not new conversation.
- Current discussion-level upvotes and reactions (not votes or reactions on individual comments).
- `views` is blank in CSV and `null` in JSON, with `viewsStatus=unavailable`: GitHub's public API does **not** expose per-discussion view counts. Repository traffic is not a substitute for topic views.

Recent windows are relative to `collectedAt`, retained when reusing a cached snapshot. This command uses the shared cache but separate keys from the audit, with a **1-hour** default lifetime (`--max-age=HOURS`, or `--refresh` for fresh data). Fetching is not an atomic snapshot: activity during collection can affect counts. Deleted responses are not recoverable, and threads migrated from issues may retain their original creation dates.

For scoring, consider `responses90d` alongside `participants90d` and `daysSinceLastResponse`, rather than just lifetime responses: long-running threads and repeated posts by one person can otherwise dominate. Open and closed discussions are marked separately so you can filter them. This exporter deliberately does not prescribe or apply score weights.

### Dark mode and AI evidence pilot

```sh
npm run topics
npm run topics -- --seeds-only
npm run topics -- --only-orgs=alphagov,nhsuk --max-threads=5 --refresh
```

This standalone collector leaves audit scores, implementation matching and discussion
activity exports unchanged. It starts with the Dark Mode and AI Community backlog
discussions, then samples public issues and PRs from `alphagov`, `ministryofjustice`,
`DFE-Digital`, `nhsuk`, `UKHomeOffice` and `hmrc`. Searches include closed threads
and use explicit topic terms in titles/opening text, ordered by latest update.
The default cap is three issue/PR threads per topic per owner, selected from the
latest ten results for each search term (or the cap, if higher). Topic-specific
titles rank ahead of body-only matches. Queries exclude Dependabot/Renovate;
local screening excludes bot-authored threads and matches confined to HTML markup.
This avoids automated review icons and dependency churn crowding out relevant
conversations, but misses comments-only mentions and is not a census.

Discussion discovery checks seed repositories, sampled issue/PR repositories and
any `--discussion-repos=owner/repo,owner/repo` additions. It reads at most 200
recently updated discussions per repository, matches titles/opening text only,
and selects at most `--max-threads` discussions per topic per repository.
All pages of comments and nested replies are fetched for selected threads.
PR evidence includes conversation comments, non-empty reviews and inline review
comments, with parent links and diff context. Failures stop the export explicitly.
Closed issues are checked for GitHub's explicit discussion-conversion event;
converted copies use the discussion as the canonical thread and retain the issue
URL as an alias, rather than counting the conversation twice.

Files go to `output/topic-evidence/` (`--out=DIR` to change):

- `topic-evidence.json`: original text, dates, authors, permalinks, thread context,
  per-thread collection times, discovery queries/counts/limits, and review labels.
- `review-template.csv`: one contextual post per topic per row; claim, quote, target, stance, basis,
  themes, use case, outcome, confidence and notes are blank for manual review.
  Copy it to `review.csv` before reviewing so reruns cannot overwrite your work.
  Copy a row to record multiple claims. Spreadsheet formula prefixes are escaped;
  use JSON for exact original text.
- `report.md`: sample breadth, limitations, source threads and the review rubric.
  Counts describe collected evidence, not support/opposition.

Review claims in context and require exact supporting quotes. Distinguish
citizen-facing AI, staff tools and developer tooling; high contrast is not necessarily
dark mode. Keep user research separate from preference. Closed/merged status,
reactions and silence are not stance evidence, and repository owners are not
participants' employers. Keyword search will miss synonyms and produce irrelevant
hits; no automatic sentiment labels or claims of representative government opinion
are made.

Use `--only-orgs=all` to take owners from the government repo scraper, without the
implementation scanner's archived/stale exclusions. This can take substantially
longer and still only searches discussions in discovered/explicit repositories.
Search truncation, incomplete GitHub results and sample caps are recorded in JSON.
GitHub indexing, unavailable/deleted posts and non-atomic collection limit coverage.
This uses separate cache keys with a one-hour default lifetime; `--max-age=HOURS`
or `--refresh` controls reuse. No text is sent to a classification service.

### Audit options

| Option | Description |
|---|---|
| `--adoption` | Count GitHub code search hits for each community component's CSS class (for example `"moj-timeline"`). Only a fallback: when `class-usage.json` from the repo scan exists, adoption instead counts government repos using each class. Results are cached for 30 days. |
| `--adoption-scope=gaps` | Only run code searches for components that aren't in GOV.UK Frontend |
| `--skip-services` | Don't scan government service repos |
| `--services-extra=FILE` | Extra service hits to merge in (default: gov-repos-hits.json in the output directory, if it exists) |
| `--class-usage=FILE` | Government repo class usage (default: `class-usage-filtered.json`, then `class-usage.json`, if present) |
| `--quality=FILE` | axe results from `quality-check.mjs` (default: quality.json in the output directory, if it exists) |
| `--skip-overrides` | Don't classify whether services' versions of covered components extend GOV.UK Frontend (saves a few thousand cached file fetches on the first run) |
| `--services-data=URL` | JSON list of repos to scan, in the [design-system-github-stats](https://github.com/alphagov/design-system-github-stats) `filtered-data.json` format (default is set in `scoring.mjs`) |
| `--only=moj-frontend,hmrc-frontend` | Only include these sources (our sources are always included) |
| `--top=N` | Number of rows in the report's candidates table (default 50) |
| `--out=DIR` | Output directory (default `output`) |
| `--refresh` | Ignore the cache |
| `--max-age=HOURS` | Cache lifetime (default 720 hours, 30 days) |

The audit and the repo scan share the `.cache/` directory.

## How it works

1. **Inventory** – reads each design system repo's file tree with one API call and extracts component and pattern names using the path rules in [`sources.mjs`](./sources.mjs). Sources without a public repo (DWP) are read from their documentation site's index pages instead, and only links on that site count, so links to the GOV.UK Design System are ignored.
2. **Services** – scans every `builtByGovernment` repo (including prototypes) in [design-system-github-stats](https://github.com/alphagov/design-system-github-stats) for components the service built itself. See [Service scanning](#service-scanning).
3. **Cluster** – normalises names (removes prefixes like `moj-` and `hmrc-`, converts `snake_case`, singularises) and merges them using [`synonyms.mjs`](./synonyms.mjs). Each cluster gets a status:
   - `covered` – GOV.UK Frontend has the component
   - `pattern` – the GOV.UK Design System has a pattern but no component
   - `partial` – related to one of ours, as listed in `related` in `synonyms.mjs` (for example date picker → date input)
   - `gap` – we have nothing

   Components found only in services get their own cluster when at least 3 repos have built them.
4. **Signals** – matches these to clusters by title and label, and by body text for distinctive phrases (multi-word or 6+ letters; body-only matches count half):
   - open discussions in the [Community backlog](https://github.com/alphagov/govuk-design-system/discussions/categories/community-backlog)
   - open issues in govuk-frontend and govuk-design-system
   - open issues in each community repo (only counted against that repo's components)
   - adoption: how many production repos and organisations use each component's CSS class, with prototype coverage counted at a lower weight; global code search hits are a fallback
   - quality: axe violations found by rendering community implementations (from `quality-check.mjs`)
   - for covered components, whether services' implementations extend GOV.UK Frontend (their file references our macros or classes) or re-implement it
5. **Score** – see [`scoring.mjs`](./scoring.mjs). Each signal is normalised to 0–1, weighted, and the total is out of 100.

| Signal | Default weight | What it means |
|---|---|---|
| prevalence | 0.3 | Other design system organisations with an implementation, discounted when the organisation's sources are stale (18+ months without a push) and scaled by its packages' npm downloads. Many teams building the same thing is the strongest sign of a gap. |
| services | 0.15 | Government repos that built their own version. Markup-bearing files (Nunjucks macros, ViewComponents, template partials, React/Vue components) count fully; lone stylesheets or scripts count 0.4; prototypes count half; repos not pushed to in 3+ years decay to a 0.5 floor at 7 years. |
| backlog | 0.2 | Engagement on matching community backlog discussions (mostly comments – upvotes are nearly always 1) |
| gap | 0.2 | 1 gap, 0.6 partial, 0.5 pattern only, 0 covered |
| ourIssues | 0.1 | Open issues in our repos that mention it |
| communityIssues | 0.05 | Open issues on community implementations, accessibility issues count double |
| quality | 0.1 | axe violations in rendered implementations (only when `quality-check.mjs` has run, otherwise the weight is dropped and the rest rescaled) |
| adoption | 0.1 | Unique production repo + organisation counts, plus 0.25 × prototype repo + organisation counts (only when filtered class usage or `--adoption` data exists, otherwise the weight is dropped and the rest rescaled) |

Sources from the GOV.UK Design System organisation (govuk-frontend and govuk-design-system) only decide coverage. They never count towards prevalence, adoption, services or community issues. This is enforced by organisation, so a new source with `org: 'GOV.UK Design System'` is treated as ours even without `ours: true`. GOV.UK Publishing Components counts as a community source.

Covered components appear in a separate section of the report. Their score shows how much activity there is around a component we already have, which is useful for spotting where community versions might improve ours.

## Service scanning

For each repo, the scan looks for files that define a UI component:

| Convention | Example |
|---|---|
| Rails ViewComponent | `app/components/timeline_component.rb` |
| Nunjucks/Jinja component | `components/date-picker/macro.njk` |
| Template partial in a components folder | `app/views/components/_status_card.html.erb` |
| React, Vue or Svelte component | `src/components/SearchBar.tsx` |
| Component script | `assets/javascripts/components/miller-columns.js` |
| Component styles | `assets/sass/components/_back-to-top.scss` |

To avoid counting things that aren't the service's own work, it:

- skips vendored and generated code (`node_modules`, `vendor`, `dist`, `public`, copies of GOV.UK Frontend and other design systems), tests and stories
- skips structural names like `base`, `layout` or `application` (`serviceNameExclude` in [`lib/services.mjs`](./lib/services.mjs))
- drops files whose content (git blob hash) is identical in 5 or more repos, such as Prototype Kit or Rails template boilerplate
- skips repos that are already sources or are kits and framework ports (`serviceRepoExclude` in `sources.mjs`)
- counts each component once per repo

For our own components, a service count often means a service has overridden or extended our component, which is worth looking at for improvements.

## Improving the results

Clustering and matching use names only, so check the output before acting on it.

- **Two things split that should be one** (or merged that shouldn't be) – edit `synonyms` in `synonyms.mjs`.
- **A community thing that extends one of ours** – add it to `related` in `synonyms.mjs` so it's scored as `partial`.
- **Generic words causing false matches** (for example "details" matching "Personal details") – add them to `textMatchStoplist`. They'll then only match a whole title, a title prefix like `Details: …` or `[Details]`, or "details component".
- **Backlog discussions that should match something** – check "Backlog discussions with no implementation found" in the report and add the phrase as a synonym.
- **A new design system** – add an entry to `sources.mjs` with a path regex whose first capture group is the component name. If it has no public repo, use `site` and a `page` per rule instead.
- **Noise in "Built in services"** – add generic names to `serviceNameExclude`, or service-specific spellings (like `datepicker`) to `synonyms`. Single-word names found only in services match issue and discussion titles strictly, like the stoplist.

## Sources

The current sources are GOV.UK Frontend, GOV.UK Design System patterns, GOV.UK Publishing Components, MOJ, HMRC, NHS.UK, NHS App, ONS, Home Office, The National Archives, Scottish Government, DfE, X-GOVUK, HM Land Registry and DWP.

- HM Land Registry components come from `LandRegistry/hmlr-frontend` and patterns from `LandRegistry/hmlr-design-system`.
- DWP Frontend's source isn't public on GitHub, so DWP components and patterns come from the index pages of [design-system.dwp.gov.uk](https://design-system.dwp.gov.uk/). There are no community issues for DWP. The retired key details bar is excluded.

Considered but not included:

- the DVSA design system repo – mostly the documentation website rather than components
- CCS `ccs-frontend` – CMS templates rather than a design system
- ports of GOV.UK Frontend to other frameworks (such as Rails `govuk-components`) – these mostly re-implement our components

### Checking implementation quality

`quality-check.mjs` renders the community implementations of the top-scoring gaps with Nunjucks (using your local govuk-frontend checkout so templates that use our macros work) and runs axe-core on the output:

```sh
npm run quality              # top 30 gaps
npm run quality -- --only=timeline,modal
```

Results go to `output/quality.json` and feed the audit's `quality` signal on its next run. Render and fetch failures are recorded but don't count. Colour contrast is skipped because jsdom has no layout.

The audit also compares the structure (tags and ARIA roles) of each top candidate's implementations and flags clusters whose implementations differ enough that they might not be the same component.

### Adoption via class usage

`scan-gov-repos.mjs --class-usage` finds repos that depend on a community npm package (moj-frontend, hmrc-frontend, @dwp/dwp-frontend and friends), then searches their view and template files for each component's CSS class. This scan can take hours the first time.

To refine an already-saved `output/class-usage.json` without running any remote scan, use:

```sh
npm run class-usage:filter
```

This reads the saved class-usage file and cached repository trees only. Repos with `prototype` in the name are removed from the production count and kept in a separate prototype bucket; both buckets require a locally verified, untruncated tree containing a package/dependency manifest (for example `package.json`, `Gemfile`, `pyproject.toml` or `go.mod`). The resulting `output/class-usage-filtered.json` lists the manifest evidence and repo/org lists for human checking. Adoption weights each unique production repo and organisation as 1, and each unique prototype repo and organisation as 0.25 by default. Change the latter with `--prototype-weight=NUM`. The audit prefers this filtered file when it exists; `--class-usage=FILE` can still point to another file explicitly.

To apply the filtered weighting to the existing audit snapshot and regenerate `report.md`, `scores.csv` and `clusters.json` without running the audit or making network requests:

```sh
npm run report:rescore
```

The report notes the timestamp of the saved audit snapshot it rescored. This updates scores from the existing inventory and signals; it does not refresh them.

### GOV.UK Frontend class usage across GitHub

`govuk-class-search.mjs` searches all of GitHub for every CSS class in govuk-frontend:

```sh
npm run search:govuk-classes
```

Class names are extracted from the compiled stylesheet (pinned with `--version=X.Y.Z`), then each class gets two code searches: one across all indexed files and one filtered to markup (`-language:css -language:scss -language:javascript -path:node_modules`), both excluding the alphagov org. Hit counts are exact; markup results are also paginated to find the repos and orgs using each class, tagging repos on the xgov-opensource-repo-scraper list. GitHub caps code search at 1000 results per query, so classes over the cap are sharded by language and flagged as truncated when a shard still exceeds it.

Code search allows 10 requests a minute, so a full run takes hours. Responses are cached for 30 days and progress is saved after each class, so interrupted runs resume cheaply. Use `--count-only` for a totals-only run (~1.5 hours), `--classes=a,b,c` or `--limit=N` for a subset, and `--max-pages=N` to sample less per class.

Output: `output/govuk-classes.json`, `output/govuk-class-search.json` and `output/govuk-class-search.md`. Note that quoted code search tokenises on punctuation, so base classes like `govuk-button` also count their modifiers, and the markup filter excludes JSX/React usage along with vendored JavaScript.

## Tests

```sh
npm test
```
