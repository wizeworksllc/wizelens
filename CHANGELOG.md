# Changelog

All notable changes to WizeLens. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security

- **Packages with known security problems are updated.** Better Auth 1.7.31, Nodemailer 10.6.11, and the packages behind
  the MCP server and SAML sign-in (hono, fast-uri, cross-spawn, fast-xml-parser), with the build and test tools.

### Added

- **Apps for iPhone, iPad, and Apple Watch.** Native apps (in `apple/`) for WizeLens Cloud, hosted or your own: what is
  wrong now, alerts, problems, errors with their stack and traces, and uptime. Acknowledge or mute an alert, and resolve or
  ignore an error. You sign in on the cloud's own page, so passkeys, two-step codes, and single sign-on work.
  They are not in the App Store yet: build them from the source.
- **Cloud: alert notices in the apps.** A fired, resolved, or reminder notice also goes to the devices where you turned it
  on, and you can acknowledge or mute from the lock screen or the watch. You choose the projects. The cloud needs an APNs
  key: `WIZELENS_CLOUD_APNS_KEY`, `WIZELENS_CLOUD_APNS_KEY_ID`, and `WIZELENS_CLOUD_APNS_TEAM_ID` (all three, or none).
- **The privacy policy covers the apps,** and lists Apple (app notifications) and Cloudflare (network) among the services that
  handle data for WizeLens Cloud.
- **Dashboard: iPhones no longer zoom into a form field.** Fields on touch screens have 16 px text.
- **Website analytics are optional.** On wizelens.com, Google Analytics loads only after you agree. Use
  **Analytics settings** in the footer to change your choice or clear the site's analytics cookies.
- **Cloud: the dashboard sends a Content-Security-Policy, report-only for now.** Pages below `/_wizelens/` carry
  `Content-Security-Policy-Report-Only` (only the site's own scripts, styles, fonts, and calls; no plugins). Browsers
  block nothing yet: they post what the policy would block to `/_wizelens/api/csp-report`, which logs each kind once an
  hour, without query strings. When no reports come in, the policy is enforced.
- **Cloud: its own Postgres and ClickHouse calls are query spans when it traces itself.** Slow queries and N+1 now read
  the cloud's own requests with their SQL; before, every ClickHouse call looked the same (a POST to port 8123) and
  Postgres calls were not seen at all. Values bound to hash and verifier columns are hidden too.
- **Python: exports go gzipped and keyed, and wait when the cloud is busy.** Traces, logs, and metrics are sent
  with gzip unless `OTEL_EXPORTER_OTLP_COMPRESSION` (or the per-signal variable) says otherwise. Each request carries
  `Idempotency-Key`: the sha256 of the export before compression, so a resent batch has the same key and the cloud
  counts its metrics once. A key you set yourself, or your own credential-provider session, wins. OpenTelemetry 1.45
  already waits for `Retry-After`; on 1.30–1.44 the add-on waits for a 503's `Retry-After` (at most 30 s) and sends
  the same bytes once more.
- **Java: batches are sent gzip and with an `Idempotency-Key`.** The add-on sets `otel.exporter.otlp.compression=gzip`
  (your own setting, or a per-signal one, still wins) and puts a new key on each OTLP/HTTP request. The exporter's
  own retries (429, 502, 503, 504, after `Retry-After`) resend that request with the same key, so the cloud counts it
  once.
- **.NET: batches are sent whole, gzip, and with an `Idempotency-Key`.** A batch the hub did not take is sent again
- **Go: OTLP sends are gzipped and carry an `Idempotency-Key`.** Traces, logs and metrics are gzipped unless
  `OTEL_EXPORTER_OTLP_COMPRESSION` (or the per-signal variable) says otherwise. Each request's key is the sha256 of its
  body, so a retry sends the same key and the cloud counts a metric rollup once. A key you set is kept. The exporters
  already wait for `Retry-After` on 429 and 503. If you set OTLP certificate variables, the exporter keeps its own
  client (and your TLS files) and sends no key.
- **Node: batches are sent whole, gzip, and with an `Idempotency-Key`.** A batch the hub did not take is sent again
  unchanged, with the same key, so the cloud counts it once; new items wait for the next batch. A batch stays under
  1 MB, follows the hub's `Retry-After` (503 and 429), is split after two timeouts or a 413, and is dropped after a 400.
- **Cloud: a "Services not sending" alert.** It fires when an add-on service that sent in the last day sends nothing
  for the rule's window, not even its 10 s heartbeat, and names each one ("api (prod) 15 min ago"). It resolves when
  they send again. Browser pages and OpenTelemetry apps are left out, because they go quiet when nobody uses them. The
  self-hosted hub refuses the rule: it does not track when services send.
- **Cloud: ingest says "busy, retry" instead of falling behind.** A batch whose metric writes are more than 2 s
  behind, or a call past 256 at once, gets `503` with `Retry-After: 5`. The sender keeps the batch. OTLP calls get the
  same 503 (code 14, UNAVAILABLE), so exporters retry instead of dropping the data as they do after a 400.
- **Cloud: a batch whose sender hung up is not written.** The sender sends it again, so writing the first copy too
  only added work and counted the batch twice.
- **Cloud: a batch sent again with the same `Idempotency-Key` adds to the metric rollups once.** Each environment
  and service of a batch is noted for two days (ClickHouse `ingest_seen`). Add-ons send the key in a later release;
  OTLP exports with the header get one id per resource.
- **Cloud: MCP clients can sign in with a Client ID Metadata Document.** VS Code and ChatGPT name themselves by an
  HTTPS address and try that before registering, and the 2026-07-28 MCP spec deprecates registration in its favour.
  The authorization server now says `client_id_metadata_document_supported: true`. Dynamic registration stays on.
- **Cloud: `WIZELENS_CLOUD_STORE_PROOFS`.** The files ChatGPT, Gemini, and Glama fetch from `/.well-known/` to prove
  the MCP address is yours (`openai-apps-challenge`, `google-connected-apps`, `glama.json`), served exactly, never
  redirected.
- **MCP: every tool has a title and all four hints, and the server has a title, website, and icon.** Each tool says
  `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`, as the Claude and
  ChatGPT directories check. Node, the hub, the cloud, and .NET answer alike.
- **Site: "Add it to your AI tool."** One-click installs for VS Code, Cursor, Kiro, and Goose, and the one command or
  setting for Claude, ChatGPT, Codex, Antigravity, Gemini CLI, and Claude Code, on `/ai/` and in the AI access docs.

### Changed

- **Cloud: one digest email for all your projects.** The daily, weekly, and monthly digests each come as one email, not one
  per project. It says how many projects need a look (an alert fired, or the error rate went up by 0.5 points or more), lists
  every project in one table, and gives errors, slow endpoints, and insights for the ones that need it. On Mondays the daily
  digest is inside the weekly one. The stop link stops that digest for every project. Average time and SQL queries are no
  longer in it. **Account → Emails** can keep new projects out of the weekly digest.
- **Charts: release names stay inside their chart.** A commit id shows its first 7 letters, and a name with no room is left out.
  Before, a long one ran over the next card. The tooltip still has the whole name.
- **Cloud: one ClickHouse read for the same series over several windows.** The Problems page reads this week and the weeks
  before it together, not one by one. In a test its 7-day reads took 1.1 s of database time, before 2.3 s.
- **Cloud: the Problems page reads counts and slow times together.** Two ClickHouse reads became one. In a test the page's
  database time went down by a quarter.
- **Cloud: shorter ClickHouse queries for examples, histograms, and trace ids.** The condition that picks the shown rows is
  written once, not once per table part, so ClickHouse plans less. In a test the bell's read took 194 ms, before 494 ms.
- **Cloud: smaller index blocks for the ClickHouse totals.** Pages read less of the rollup and histogram tables. The first
  start swaps the older tables for new ones; no row is lost, but pages can miss numbers for a moment while it runs.
- **The last lists use the shared table.** A trace's queries, HTTP calls, logs, and messages, a service's busiest
  endpoints, and the Database page's top insights are tables with the same look; those of a trace sort by column. Lists of
  more than 15 rows (members, invites, checks, SLOs, tags, dashboards, and more) get a search box.
- **Services, Hosts, and Kubernetes: the tables work like the others.** Search, filters (kind and status; cluster,
  namespace, and phase), and Export sit in the table's card, and the server sorts and pages. Search now also finds
  workloads and nodes.
- **The main tables work the same way.** Requests, Traces, Errors, Database, Logs, and Users share one table: a mark
  on every column that sorts, the same edges and page buttons, and sorting on the server over every row. The "Order"
  boxes are gone, as a click on a column does the same; older links with `sort=` still work. Users can be exported.
- **Search and filters sit in the card of their table.** They fit the width of that card: in a narrow one, the filters
  open from one button.
- **Postgres and SQLite: the database groups the metrics too.** The Metrics page got a row for every series; now it gets one per
  metric, service, and point, like on ClickHouse. In a test with 1,000 series, 24 hours took 0.8 s, before 1.2 s.
- **Problems is a table.** Search it, filter by service, status, metric, or cause, sort by any column, page through
  it, and export it. The server does that work and keeps what it found for a minute, so a click does not read the
  database again.
- **Hub and cloud: the dashboard no longer loads whole traces in the background.** It loaded up to 300 with all their
  spans every 5 seconds, for the bell, the logo dot, and search. The host now works these out (`api/models/bell`) and
  sends the few lines they show. The bell groups errors as the Errors page does, over every request of the day.
- **The Metrics page shows every service at once.** Four charts on top draw all services together and name the highest
  one. Below, each service is one slim row with its newest value and trend of CPU, memory, heap, event loop delay, GC,
  and more; click a heading to sort, or a service to see all its charts beside the table. **All metrics** shows every
  metric as a small chart, with Kubernetes metrics in their own group. Before, each service had its own box, so about
  five fit on a screen. Links to a metric open as before.
- **Cloud: ClickHouse has 1 CPU reserved, not 0.2.** It uses about 0.8 CPU all day, so other pods on its node can no
  longer take its share. Reads stop waiting for CPU when the node is busy.
- **Cloud: pages load fast as data grows.** Metric reads join only the series they found (one alert read 1.6M rows;
  now 51 ms). Whole traces load without `FINAL` (6.2M rows read; now 163k in 69 ms). Group examples are found in two
  steps. The metric writer keeps each series' last value in memory, so ClickHouse is not asked for it on every batch.
  Many people on one page share one set of queries, and each query names its page in `log_comment`
  (`wizelens:<page>`).
- **Dashboard: loading is calm.** Pages show grey shapes like their content in place of "Loading…". A page you open
  again shows its last numbers at once, and a thin bar under the top bar shows while new ones load.
- **Dashboard: new data reloads the page at most every 10 s, and never in a hidden tab.** A busy project announces new
  data every 2 s, and each reload ran every query of the page again (22 ClickHouse queries for the overview). An open
  tab now reloads at once, then at most once per 10 s; a hidden tab reloads once when it is shown again.
- **Cloud: ingest answers 202 as soon as the batch is queued.** Add-on, OpenTelemetry, and browser batches are
  parsed, checked, and redacted in the call, then wait in a queue; a writer per partition (project, environment,
  service) writes them in order. A slow write no longer holds the sender's call open. A full queue answers 503 with
  `Retry-After`, a failed write is tried 5 times with backoff, and usage is counted when the batch is accepted. The
  queue is in memory by default (`--queue`, `--queue-max-mb`); on shutdown it writes what waits first.
- **Cloud: traces itself** (`WIZELENS_CLOUD_SELF_TOKEN`, `WIZELENS_CLOUD_SELF_ENDPOINT`). Dashboard and API calls,
  logs, process metrics, and ingest-queue gauges (waiting batches, bytes, oldest age, given up) go to a project like
  any app's. Intake is never traced, so the cloud never traces taking in its own data.
- **Cloud: web and worker pods** (`--role web|worker`, `WIZELENS_CLOUD_ROLE`). Web pods answer calls and queue
  ingest, and can run side by side, so a deploy no longer stops ingest. One worker pod writes the queue, settles, and
  runs the jobs. Rate limits are shared through Postgres, new data reaches open dashboards over NATS, and migrations
  take a lock. Splitting needs Postgres and a `nats://` queue; the default is still one process (`all`).
- **Cloud: the ingest queue can live in NATS JetStream** (`--queue nats://...`). Batches survive a restart or a
  deploy, a writer that crashes mid-batch gets it again (written once, by its batch id), and batches that fail every
  try move to a dead-letter stream for 7 days. WizeLens Cloud runs its own NATS server in its namespace.

- **Site and docs: WizeLens is in Claude's connector directory.** The Claude row on /ai and the AI access docs
  open the listing at claude.ai/directory/wizelens, and the page names Glama and the official MCP Registry too.

### Fixed

- **Metrics with a service picked on "All projects" no longer says "No metrics".** The page did not know the service by its name with the project.
- **Cloud: a page asks for its numbers once when you open it.** The project written into the address bar after a click
  changed the order of the request, so each page loaded twice.
- **Cloud: "Stats are catching up" no longer counts traces that are done.** When two services sent parts of one trace
  at almost the same moment, the older part could be saved last, and its older time was noted as "stats done up to
  here". The trace then looked unfinished for up to 6 hours, though its numbers were right. The newest time now wins.
  A part that arrives while a trace's stats are being made is now always added to them.
- **The bell asks the server once a minute.** It asked on each change, and each answer read a whole day. Its answer is
  smaller too.
- **The Database, Insights, and Security pages send only what they show.** They sent every insight of the range (3.5 MB for a
  day on a big cloud); now the listed ones and the counts.
- **The Database page works with very long queries.** On ClickHouse it failed with error 500 when the queries on the page were
  over about 1 MB together, because their texts went in the address of the read. Long parameters now go in its body.
- **Overview, Database, and Traces read less.** They read the example and all endpoints of every insight, now and in
  the period before, to show three. Now only of those three. A slow page also rests before it reloads for new data.
- **The Problems list sends only what it shows.** Each problem in it came with all its anomalies and causes; now an opened
  problem does.
- **Cloud: the Problems page no longer runs the server out of memory.** With thousands of endpoints it held about 50 buckets
  for each one, now and in every earlier week. ClickHouse now sends only the endpoints busy enough to be a problem, and
  works out the 95th percentile itself. The page finds the same problems.
- **Cloud: slow pages, and an Overview that sometimes failed.** ClickHouse now adds up, ranks, and packs what a page shows; before, the server got a row for every series, bucket, and histogram bin (250 MB for a day of Metrics). Metrics and Problems open several times faster, and other requests no longer wait behind them. A page no longer fails when new data arrives between two of its reads.
- **The Metrics page opens for a long time range.** With many services, a day of numbers can take longer than the
  10 seconds between two refreshes. Each refresh dropped the answer that was on its way, so the page said "Loading
  metrics" forever. It now waits for that answer, and does not ask again before it is here.
- **Cloud: busy pages load again.** Pages with many groups (Database above all, whose groups are whole SQL texts)
  failed with "Something went wrong on the server": the example read sent every group name to ClickHouse as one value,
  past its size limit. ClickHouse now finds those groups itself.
- **Cloud: a connected agent stays connected while its maker's site is down.** Claude, VS Code, and ChatGPT name
  themselves by a web address, and the cloud read it again on a token check at most an hour old (for VS Code, on nearly
  every one). When that site did not answer, the agent got a 401 and had to sign in again. The last good answer now
  counts for a day, and a check that could not be done is a 503.
- **Cloud: connecting an agent always shows the consent page.** For 10 minutes after you allowed an app, the same app
  could get a new code without asking.
- **Cloud: the nightly ClickHouse backup no longer stops the cloud for minutes.** It read the disk at full speed, so
  ClickHouse did not answer and the ingest queue backed up every night at 03:20 UTC. It now reads at 25 MB/s.
- **Cloud: web pods no longer deadlock on shared rate counts.** Each pod wrote its counts in its own order; now every pod
  uses the same order.
- **Cloud: "All projects" pages read issue states and retention in one query each**, not one per project.
- **Cloud: the ingest queue puts back in line batches its server lost track of.** After a crash, the queue server
  (NATS) could lose its newest batches and hand their numbers out again; the writers were already past those numbers,
  so new batches sat unwritten and the queue looked stuck (395 batches for an hour on 2026-12-14). The writer now
  checks every minute and re-sends any batch left behind, and NATS writes each batch to disk before it answers
  (`sync_interval: always`), so a crash no longer loses them.
- **Cloud: the ingest queue waits out a database outage instead of giving batches up.** A batch was given up (moved
  to the dead stream) after 5 tries in about 15 seconds, so an outage longer than that lost data until someone
  requeued it by hand, and the dead alert emailed every hour for 7 days. Now a failure where the store did not answer
  or was not ready (no connection, a timeout, a ClickHouse 5xx, a Postgres connection error) keeps its batch and tries
  every 30 seconds until the write works. Only a batch the store refused (for example a ClickHouse 4xx) is given up.

- **Cloud: an agent's MCP calls check its token once per 30 seconds, not on every call.** Each check made Better Auth
  look up the MCP resource five times, which WizeLens flagged as N+1 and duplicate queries on `POST /mcp`. Only good
  answers are kept, never past the token's own expiry, and by the token's hash. An app's project list, already checked
  against its grant, is no longer looked up a second time.
- **Cloud: one MCP call reads the same project rows once.** A tool that builds several pages asked Postgres for the
  project's retention three times and its issues twice. Within one MCP request a repeated SELECT now reuses the first
  answer; any write forgets them all.
- **Cloud: "Stats are catching up" no longer sticks on the web pods.** A web-only pod loaded the list of traces
  waiting for stats once, at start, and only the worker settles them, so it kept counting a few traces that were long
  done ("2 traces left", for hours). Web-only pods now read the list from ClickHouse again every 15 seconds.

- **Cloud: the Services list reads all projects in one query.** In the all-projects view it asked Postgres once per
  project for services and again for environments (an N+1); now each is one query. A request also looks up who is
  signed in once, where `/api/info` looked them up twice.
- **Node: a database driver's own HTTP call is no longer a second span.** Inside a query span (ClickHouse,
  Elasticsearch), the driver's `fetch` or `node:http` call is part of the query, so it no longer shows up as
  "Excessive fetch requests" next to the query's own N+1 finding.
- **Pages ask each question once.** Two parts of a page that need the same rows (the Insights page's route and
  component insights both read page views) now share one read instead of running the same query twice.
- **Cloud: a page's ClickHouse reads go as one call.** Reads a page starts together are sent as one query, so the
  Insights page makes one call where it made nine to twelve, one per kind. A batch that fails runs read by read, so
  each read still gets its own answer or its own error.
- **Dashboard: the live stream comes back after a release.** During a rollout the host answers with an error for a
  few seconds, and browsers then drop an event stream for good: live updates stopped and the "new version" notice
  never showed until a manual refresh. The tab now opens the stream again (2 s, doubling, at most 60 s), reloads
  what it missed, and checks for a new version then and 90 s later, when the rollout is done.

- **Cloud: a metric write no longer reads the whole histogram table first.** Before adding to a bucket's
  histogram, the cloud reads the stored one. That read named neither the metric nor used `IN`, so ClickHouse could not
  use the table's index and scanned the project's whole table. It grew slower all day (up to 9 s, about 3 CPU cores),
  and senders with histograms timed out. It now names every sort-key column: 0.94 s became 0.01 s on production data.
- **Cloud dashboard: the organization in the picker is always the one the numbers come from.** With two
  organizations, a saved or linked organization and project could disagree: the picker named one, and the page read
  the other, so it showed zeros. They are now made to agree after every change (a new project brings its
  organization, a new organization its projects), and a new organization clears an environment kept from the old one.
- **Cloud: metric writes no longer wait behind every other project.** All metric writes ran one at a time, for every
  project together. Past one hour of work per hour, add-on batches waited longer than their 5 s timeout, were sent
  again, and the queue grew until the process ran out of memory. Writes now run one at a time per project,
  environment, and service, and different services write side by side.
- **Python: OpenTelemetry stays below 1.46 (instrumentation below 0.67b0).** 1.46 moved `LoggingHandler`, added
  `is_batch` to the DB-API span hook, and passes `timeout_millis` to log processors, so request logs and SQL
  parameters failed on a fresh install.
- **MCP: each tool's title is in its annotations too.** Claude's directory reads `annotations.title` and flagged all
  18 tools as untitled; the title stays on the tool as well.
- **MCP: no tool description or server instruction names another tool.** Claude's directory and Google's Connected
  Apps policy both refuse descriptions that steer the model toward other tools. A tool now says what it returns, and
  the `project` argument says what it takes.

## [1.0.0-rc.2] — A lighter React hook, and the full list of removed names

### Fixed

- **lens-react: `@wizeworks/lens-react/install` does no work on a page WizeLens does not capture.** The import
  still hooks React before it loads, but per-component render stats are kept only while a capture runs, and in the
  first 10 seconds after the page loads, before the app can start one. A page whose server sampled it out, or where
  `WizeLensProvider` has `enabled={false}`, stops walking the render tree after that. Before, it did this work on
  every React commit of every page, for the life of the tab. Stats stop again when the last capture stops.

## [1.0.0-rc.1] — The 1.0 names

### Changed

These names freeze at 1.0, so each one is fixed now. The old names are removed, not kept beside the new ones. Find the
old name in your code or config, and put the new one in its place.

- **One send-to setting.** A service sends to a hub or to the cloud, so "hub" was the wrong word.

  | Where | Old | New |
  |---|---|---|
  | Env, every SDK and the CLI | `WIZELENS_HUB`, `WIZELENS_HUB_TOKEN`, `WIZELENS_URL` | `WIZELENS_ENDPOINT`, `WIZELENS_TOKEN` |
  | Node options | `hub`, `hubToken` | `endpoint`, `token` |
  | .NET options | `HubUrl`, `HubToken` | `Endpoint`, `Token` |
  | Python, Java, Go settings | `hub` / `hub()` / `Hub` | `endpoint` / `endpoint()` / `Endpoint` |
  | CLI flag | `--url` | `--endpoint` |
  | Inject chart | `hub`, `hubTokenSecret` | `endpoint`, `existingSecret: { name, key: token }` |
  | Inject annotation | `wizelens.dev/hub` | `wizelens.dev/endpoint` |
  | Inject webhook env | `WIZELENS_INJECT_HUB`, `WIZELENS_INJECT_HUB_TOKEN_*` | `WIZELENS_INJECT_ENDPOINT`, `WIZELENS_INJECT_TOKEN_SECRET`, `WIZELENS_INJECT_TOKEN_KEY` |
  | Collector chart | `ingestKey`, `existingSecret.key: ingest-key` | `token`, `existingSecret.key: token` |

  The hub's own `WIZELENS_HUB_*` settings, such as `WIZELENS_HUB_TOKEN` for `--token`, keep their names: they set up
  the hub, not a sender.

- **Other renames.**

  | Package | Old | New |
  |---|---|---|
  | lens-node, .NET, Python, Go | `serviceName`, `ServiceName`, `service_name=`, `WithServiceName` | `service`, `Service`, `service=`, `WithService` |
  | lens-node, .NET | `enableMcp`, `EnableMcp` | `mcp`, `Mcp` |
  | lens-node, .NET | `logs.sampleRate`, `Logs.SampleRate` | `logs.rate`, `Logs.Rate` |
  | lens-hub | `logMaxAgeMs` | `logsMaxAgeMs` |
  | lens-node | `wizelensFastify`, `wizelensKoa`, `wizelensHono`, `wizelensLogProcessor`, `wizelensMetricExporter` | `wizeLensFastify`, `wizeLensKoa`, `wizeLensHono`, `wizeLensLogProcessor`, `wizeLensMetricExporter` |
  | lens-node/next | `nextWizeLens` | `currentWizeLens` |
  | lens-cli | the `lens-cli` command | `wizelens` |
  | lens-cli | `wizelensSourceMaps`, `withWizeLens` (Next.js) | `wizeLensSourceMaps`, `withWizeLensSourceMaps` |
  | lens-vue | the plugin `WizeLens`, `WIZELENS_KEY` | `WizeLensPlugin`, `wizeLensKey` |
  | lens-react | `useWizeLens()` | `useWizeLensRecorder()` |
  | lens-react | `createRecorder`, `startBrowserCapture`, `CaptureOptions` | `createReactRecorder`, `startReactCapture`, `ReactCaptureOptions` |
  | lens-browser | the `version` option | `release` (it did the same) |
  | lens-core | `HubSendState`; `api/info` fields `hub`, `hubSend` | `SendState`; `sendTo`, `send` |
  | .NET | `WizeLensKafka` | `WizeLensKafkaExtensions` |
  | Cloud | `--allow-private-webhooks`, `WIZELENS_CLOUD_ALLOW_PRIVATE_WEBHOOKS` | `--allow-private-targets`, `WIZELENS_CLOUD_ALLOW_PRIVATE_TARGETS` (it covers uptime checks too) |
  | Cloud | `WIZELENS_CLOUD_CHECK_PWNED` | `WIZELENS_CLOUD_CHECK_PWNED_PASSWORDS` |
  | Wire, `POST api/client-spans` | `sentAt` | `sentMs` |

- **Each package exports only its public API.** The helpers other WizeLens packages share moved to an `/internal`
  path (`@wizeworks/lens-core/internal`, `@wizeworks/lens-node/internal`, `@wizeworks/lens-hub/internal`,
  `@wizeworks/lens-browser/internal`). `/internal` is not covered by semver. `@wizeworks/lens-node/kit` and
  `@wizeworks/lens-hub/kit` are now `/internal`. lens-node no longer exports `TraceStore`, `SqlitePersister`,
  `MetricStore`, `StoreSpanProcessor`, `toContractSpan` or the core types; import types from `@wizeworks/lens-core`.
  WizeLens packages now depend on the exact same version of each other.

  | Package | Old | New |
  |---|---|---|
  | lens-node | `CATEGORY_ATTR` | `@wizeworks/lens-node/internal` |
  | lens-react | `installReactHook()` | `import "@wizeworks/lens-react/install"` as the first import of your client entry, before React. It installs on every page; see [1.0.0-rc.2] for what it costs on a page that is not captured. |
  | lens-react | `reactFramework`, `reactStatsSpan`, `drainReactStats`, `firstCommitMs`, `collectCommit`, `topComponents` | Private. `createReactRecorder` and `startReactCapture` use them. |
  | lens-react | lens-browser's helpers (`createPageMonitor`, `newPageView`, `errorSpan`, `getSessionId`, …) | Not re-exported. Import them from `@wizeworks/lens-browser/internal`. |
  | lens-browser | `startWizeLens(options, source)` | `initWizeLens(options)` |
  | lens-browser | `setBrowserUser`, `setBrowserApp`, `setBrowserRelease` | The `user`, `userName`, `service` and `release` options of `initWizeLens`, and `setUser()` on what it returns. |
  | lens-browser | `createRecorder`, `startBrowserCapture`, page and HUD helpers | `@wizeworks/lens-browser/internal` |
- **.NET hides its storage and analysis types.** About 85 types in `WizeLens.AspNetCore` (`Model`, `Storage`,
  `Search`, `Analysis`, `Tagging`) are now internal, with `ProfiledDbCommand`'s constructor, `WizeLensSampling.KeepByRate`,
  `WizeLensRequest.TagPrefix` and `WizeLensDbCommandInterceptor`. The adapter packages depend on the exact
  `WizeLens.AspNetCore` version. The packages now ship XML docs.
- **lens-react's HUD is "auto" by default**, like lens-browser: it shows when the endpoint answers and stays hidden
  otherwise. `hud={true}` and `hud={false}` still force it.
- **Every on/off variable reads the same words.** `true`, `1`, `on` and `yes` turn it on; `false`, `0`, `off` and `no`
  turn it off. Any other word logs one warning and keeps the default, in every SDK, the hub and the cloud.
- **Every SDK reads the same env vars.** Node now reads `WIZELENS_KEEP_ERRORS`, `WIZELENS_KEEP_SLOW_MS` and
  `WIZELENS_REDACT_KEYS`. .NET now reads those three and `OTEL_SERVICE_NAME`, when `AddWizeLens` runs. A blank
  `WIZELENS_KEEP_SLOW_MS` means "not set" everywhere, so the default of 1000 ms applies.
- **The wire has a version.** `api/info` answers `protocol: 1`. A later breaking change goes to `api/v2/…`, and
  receivers ignore fields they do not know. See [CONTRACT.md](docs/CONTRACT.md#versioning).
- **WizeLens moved to [github.com/wizeworksllc/wizelens](https://github.com/wizeworksllc/wizelens).** Images are at
  `ghcr.io/wizeworksllc/*` and charts at `oci://ghcr.io/wizeworksllc/charts`. The old GitHub URLs redirect. The Go
  module keeps `github.com/brandonkorous/wizelens/go`, because a new path is a new module for every user.
- **npm pre-releases use the `next` tag**, so `npm install` gets the last full release.
- **The cloud's usage text lists `copy-telemetry`.**

### Fixed

- **An OAuth callback no longer keeps its code.** A sign-in callback such as `/callback?code=…&state=…` was stored
  with the code as it came, because `code` is not a fragment of any secret key. Now `code`, `code_verifier` and
  `oauth_verifier` lose their values in `url.query` and `url.full`, in the Node and .NET SDKs alike. They match as
  whole names, so `zipcode` and `country_code` stay.
- **A webhook subscription check is no longer a secret in the URL.** Meta, YouTube, and every WebSub hub send
  `hub.verify_token` in the query of a GET with `hub.mode` and `hub.challenge`, and the app cannot move it. The
  Secret in URL rule now skips that one key in that one request, in the Node and .NET rules alike. The value is still
  redacted, and a `hub.verify_token` anywhere else is still flagged.

- **A span name no longer keeps a secret.** Redaction ran on span data but not on the span's name, so a name such
  as `GET /m/<signed token>` or `GET /callback?access_token=…` was stored as it came. Now a name loses the query
  and fragment after its path, and a token in it becomes its marker: `GET /m/[redacted:signed-token]`. This holds for
  the Node and .NET SDKs, for spans a page or an add-on posts, and for OTLP spans from any OpenTelemetry SDK at the
  hub and the cloud. The Security page still finds a secret that only the name held.
- **The Cloud page no longer logs a React error.** Cloudflare hides email addresses in a page, so a demo line with
  one no longer matched what React drew. The demo lines name people instead.
- **The audit log names the tool an AI agent called.** Each "AI agent read data" row now says which tool it was,
  such as get_trace, next to the app and the project.
- **One cause is one error group, even when its message carries a new id each time.** An id that mixes letters and
  digits (`98e67ed59e1d1-3b41cfc74bcsm8501403a91`) split groups before, so one Gmail "421 Try again later" became 7
  groups. Now a word with 3 or more separate runs of digits is an id, and `utf8`, `sha256`, and `v1beta1` stay words.
  Stats rebuild once. A group you resolved, ignored, or assigned under an old key keeps that state.
- **A metric chart in seconds or bytes says its unit on every label.** The axis said "Values in s" while its numbers
  were in ms, so a `nodejs.eventloop.delay.max` line at 150 ms read as 150 s. Now each axis label carries its own unit,
  as the list does.
- **The Kubernetes page no longer stops the cloud.** A cluster that runs CronJobs makes a new Job and a new pod
  for each run, so a day can hold thousands of each. The page counted the pods of each workload and node by
  reading every pod again, and 17,400 pods took 14 s. In that time the cloud answered nothing, not even its
  health check, so Kubernetes restarted it. The page now sorts the pods once, and the same day takes 0.2 s.
  The numbers on the page do not change.
- **The site builds every time.** The site and the Next.js sample move to Next.js 16.4.6. Next.js 16.4.4 and older
  have two cache advisories (GHSA-mfr8-8qww-v76h, GHSA-vc7v-qv4w-wrv8), and the build stopped on them. Neither app
  uses `"use cache"`, the feature they are about.
- **New SLO opens in a window.** New SLO and Edit open over the page like a new alert, with the project first and the
  fields in two even columns. Under Target, a line says what the target allows ("about 43 min of full outage in 30
  days"). Every form in a window now has the same space between its rows.
- **The cloud page is shorter on a phone.** Each feature tile shows its title and first sentence. Show more opens
  the rest and its live demo.

- **Search finds SQL parameter values.** A plain word in Search now also matches the values a query ran with, so
  an order id or an email finds the span that used it. Spans saved before this update match once they are searched
  by attribute (`@wizelens.db.parameters:*value*`).
- **A trace's SQL is easier to read.** A query taller than about nine lines folds to five with "Show the whole
  query", and each parameter shows its name, the column it is compared with, and its value, so a hidden value reads
  "BuyerId [redacted:email]" instead of a line of JSON.
- **Names wrap instead of being cut on a phone.** A list's name column now uses the card's full width; database
  names on the Overview wrap at their dots; sizes keep their number and unit together; and long text in a list
  (a tag's description, an audit detail) reads as a paragraph under its label.
- **On a phone the dependency map is a list.** Each call reads "Web App → Web, 10 calls, p95 103 ms" and links to
  the service it calls. Trace compare keeps its numbers as a small table headed A, B and B − A, and a chart with
  more than four lines shows four names and "Show all".
- **Empty states say what is true.** Uptime with no checks no longer says "All up" over four dashes; Problems with
  nothing to show drops its four zero cards; a device that never opened a page says "No views"; a request with no
  page view says why Rendering is empty; a page view says why it has no method or status; Rendering says why
  hydration is empty; and a service's "not sending" bands are grey, not the error color.
- **A Kubernetes cluster's data all arrives.** The cluster collector sends one resource per pod, node and workload
  in each export, and the hub and cloud saved each one on its own: on a 77-pod cluster that took longer than the
  exporter waits, so only a few pods' phases arrived and nodes showed "0 of 3 ready". An export's infrastructure
  resources are now saved together, with each point keeping its pod and node.
- **Usage bars sit on one line again.** The Kubernetes, Hosts and service pages shared a class name with Billing,
  whose layout won, so each bar's percent dropped below and beside it. Kubernetes CPU and memory columns now always
  show the amount (such as 140 MB), with the bar and its share of the limit beside it.
- **Counts in unit "1" are numbers, not percents.** OpenTelemetry's unit "1" means any plain number, so page faults
  showed as "418,452,848,767%". Only a metric named as a share (utilization, ratio, fraction) shows as a percent now.
- **Every drop-down is the same drop-down.** Form and filter drop-downs opened the system's own list, often dark
  on a light page, while the top bar's menus used the dashboard's look. All of them now open one list in the
  dashboard's colors in both themes, with the arrow keys, Home, End, typing a letter to jump, Enter and Escape.
- **The alert form's fields line up.** Metric, Condition, Over the last and Remind while firing had no label on
  screen, so they sat higher than the labeled fields beside them. Each now has its label, and the on switch reads
  "Rule is on" and lines up with the drop-down beside it. The SLO, dashboard panel and log rule forms got the same fix.
- **Tables read as cards on a phone.** Under 560 px wide, every table row becomes a card: its name on top, then
  each value beside its column's name, with the row's buttons wrapping under them. Nothing is cut at the right edge
  or needs a sideways swipe. The docs' wide tables do the same.
- **A phone shows the numbers first.** Stat cards are shorter, facts under a title go two to a line, a detail page's
  buttons sit under its numbers, a long query or route title shows three lines with "Show all", and Security folds
  away the OWASP categories with no risks. Security and Insights filters sit behind the one Filters button.
- **Metrics always shows a chart.** The first metric opens when none is picked, metric names break at the dots only
  where they must, and on a phone the chart sits above the list and a tap scrolls to it. The axis shows plain
  numbers with the unit said once, the summary says when it adds up several lines, and units read as words
  ("work item", not "{work_item}").
- **Kubernetes counts match.** Pods that stopped reporting in the range are left out of the pod tables, with a box to
  show them, so the table and the Pods card agree. A node's pod table drops the node column, and the CPU axis
  reads in millicores when the values are small. Each service row links to its traces and logs.
- **The site has a dark theme.** wizelens.com and its docs follow the device's light or dark setting, in the same
  colors as the dashboard's dark theme. A long docs or legal page has an "On this page" list under its title on a
  phone or tablet, and the changelog's version chips sit on one line with arrow buttons.
- **Tab rows on a phone have arrow buttons.** When a row of tabs is wider than the screen (a trace's tabs, a panel's
  tabs, the settings sections), a left or right arrow button shows at the edge that hides more. A tap moves the row
  along; no fade hides the last tab.
- **A dead invite link says what happened.** An invite that was used, expired or withdrawn now names the
  organization, says which of the three it was, and names who to ask for a new one, instead of "not found".
- **Counts read as words.** Whole counts show as numbers with separators, and a unit in braces is said in the
  plural when the count is not one: "3 work items", "5 threads", "1 thread".
- **Charts leave gaps empty.** A line chart with missing points no longer fills the gap under it, so a pause in
  data looks like a pause.
- **Long paths keep their end.** On Requests and the Overview a long path cuts in the middle and keeps its last
  step, such as "/Identit… /Login?ReturnUrl=…". Database shows three lines of each query in its list.
- **Phones show lists sooner.** Bottleneck names wrap in their bars instead of pushing the page wide, the Logs
  save-search line is one short row, and labels, stack traces and small text are at least 12 px.
- **Clearer small screens.** The trace timeline shows start, middle and end on a phone so labels do not overlap; a
  chart legend keeps each name on one line; the status page names a day when you tap its bar; a new uptime check
  says how much of 7 or 30 days it has measured; an alert's chart says why it starts on the rule's first check; the
  HUD's call list shows full names on a phone; Rendering says how many views had no known device; and the sign-in pages have larger links, one a line, with a way back
  from every card.
- **Phone cards show whole values.** A cut cell wraps inside its card, a trace's findings fold to two with "Show
  all", its numbers come before its buttons, and a link to a trace tab opens with that tab in view. Card labels use
  the text font, a sort row starts with "Sort by", and a list you can pick from has a "Select all" box.
- **Long names break at their parts.** A stack trace wraps at folders and dots, an insight's endpoint at its
  slashes, a setup line after `=` and `/`, an uptime check's URL at its slashes, and a pod's workload at its slash.
  Docs tables do the same with settings and package names, so `otel.exporter.otlp.endpoint` breaks at its dots.
- **Charts fit their numbers.** A line chart scales to its own top instead of at least 1, so a pod using 2 millicores
  fills its chart, and a single point shows as a dot. Metric trend lines start at their first value. A host's CPU
  chart keeps its 0 to 100% axis.
- **Clearer values where data is missing.** An alert that has not run says "Not checked yet" or "No data to check";
  a host with no network data says so instead of 0 B/s; a shared link with no note says "Not named"; and a failed
  5xx request with no exception is named "HttpError: HTTP 503" instead of "Error: error".
- **Times and days are named.** A trace shows the date under its start time, a status page bar names its UTC day
  (and a phone says to tap a bar), and a new uptime check counts the time it has measured in minutes.
- **On a phone a trace timeline row is its name over a full-width track,** so short spans still show as bars.
- **Hosts and Kubernetes read better on a phone.** Host cards show Disk next to CPU and Memory, and a pod links to
  the requests it served. Millicore axis ticks no longer repeat.
- **The read-key intro shows its header as code** (`Authorization: Bearer <key>`), and setup snippets keep each
  value whole.
- **Tab rows keep the open tab in view** after counts, fonts, or tabs that a plan adds load in.
- **Billing's daily chart is easier to read.** Each day is a slot you can tap to see its numbers, the first and last
  dates sit under it, and a usage bar with a little use still shows a sliver and its share.
- **Blazor's own downloads are not app calls.** The browser add-on no longer records Blazor's `_framework` downloads as
  calls your app made.
- **Each Services table says what it lists**, database boxes on the dependency map lead with the database name,
  service chips stay on one line in desktop tables, and an empty Hydration Time card says no UI framework was seen.
- **Delete account names the organizations that go with it.**
- **Docs on a phone.** The docs search box drops its Ctrl K hint, the Errors page explains only the filters that need
  it, an "On this page" button returns to the section list, and the auto-install page opens with a "Pick a way" table.
- **The site's stack pages and story come up sooner.** A stack page's facts are one row each on a phone, so its code
  demo starts near the top of the second screen, and the story's first chapter shows on the first screen at 1440.
- **The HUD shows calls made before it started.** A page's first fetch calls, made before the HUD loaded, now show
  with their server names, SQL and timing. The route shows on a phone, Server and Database say "Not traced" on a
  page with no WizeLens server, and the HUD moves up so the Next.js dev badge stays clear.
- **Errors from a dev server rebuilding are grey.** ENOENT on `.next/` files and Jest worker errors read "Dev server",
  never count as critical, and fire no alert. An error type shows once when the message already starts with it.
- **Database hides a column the driver cannot fill.** With EF Core or SqlClient, Table Hotspots drops Rows Returned and
  says why. A bar list no longer draws a sliver for zero.
- **The SLO chart keeps moving after the budget is spent.** It shows the budget used, and rises past 100% when over.
- **Email links open the right organization.** Usage emails name the organization, and Organization and People pages
  follow a link's organization. The "link was for a project you cannot open" note no longer shows after someone
  else signed out of the same browser.
- **The node auto install no longer says it is off in production while it sends to a hub.**
- **Connect reads well on a phone.** Settings sit beside their labels, and Add-on options shows all 20 at once.
- **Stack pages are shorter on a phone.** Each capture list flows as one line of text.

### Added

- **A page for security scanning.** wizelens.com/security-scanning/ shows the OWASP Top 10 rules, the package check, and
  how secrets stay hidden, with one real day on RocketEase: the risks WizeLens found that morning, all fixed by night.- **The Cloud page shows the real thing.** Two screens from WizeWorks' own organization: nine products on one
  Services list, and the month's bill in gigabytes.
- **A page for AI access.** wizelens.com/ai/ replays a real Claude session against production, then shows the audit
  log of those calls, how to connect, the 18 tools, and what an agent can never do. The menus link to it.
- **A page for Observability.** wizelens.com/observability/ shows errors, logs, uptime, services, and hosts from real
  production screens, with what each one does. The top menu groups Tracing, Insights, Observability, and AI access
  under Features.
- **A page for Insights.** wizelens.com/insights/ shows a real N+1 that WizeLens found in production: eight calls
  to LinkedIn, one after another, with the rules behind each insight, how to track one like a bug, and Problems.
  The footer and the top menu link to it.
- **/install and /free pages on wizelens.com.** /install walks from nothing to a first trace (API, database, browser, dashboard),
  then the no-code options, every platform, what happens in production, and the local hub. /free compares the three free
  ways to run WizeLens (inside the app, the hub, Cloud Free), states the free plan's rules, and links the MIT code. Both
  open on a real screenshot of the in-app dashboard that zooms on scroll; the footer links them.
- **A /tracing page on wizelens.com.** It shows one request from the browser click to the SQL with real screenshots
  of a production app: the trace, the timeline, the service map, Insights, and the HUD. Each screenshot zooms onto the
  row its text is about as you scroll.
- **Connect says whether the hub takes the data.** "Sends to" shows "Sending · last batch …", or why nothing gets
  there (no key, a refused key, a limit, no answer) and what to change, for Node and .NET (`hubSend` in the info API).
- **Single sign-on shows each person.** Under the provider, everyone who signs in with it, with what the last
  5-minute check said: confirmed, no answer, signed out by the provider, or not signed in.
- **Preferences follow your account.** Theme, default range, time zone and clock are saved to the account in the
  cloud, so every browser you sign in on uses them (`GET api/me` and `PATCH api/me/prefs`).
- **The Messages tab names each message.** A RabbitMQ message shows its routing key (such as
  `OrderStartedIntegrationEvent`) beside its queue, service and message id.
- **Members from your identity provider are marked.** A person SCIM added reads "From your identity provider
  (SCIM)", and removing them warns that the provider adds them back at its next sync while they are active there.

## [0.3.0-alpha.14] — A steadier ClickHouse, and every screen checked

### Fixed

- **The cloud never floods ClickHouse with queries.** Every ClickHouse call of a process (each settle worker thread
  has its own) now waits for one of 24 slots, so a page or a rebuild that asks for many reads at once queues them
  instead of sending them all. Before, one burst could pass ClickHouse's limit of 1000 queries at a time
  (`TOO_MANY_SIMULTANEOUS_QUERIES`) and add to its memory use. Set `WIZELENS_CLOUD_CLICKHOUSE_CONCURRENCY` to change
  the number.
- **Fixes from six persona runs** (a developer on kanNINJA's in-app dashboard, a database admin on the cloud, a
  .NET developer on eShopOnWeb with SQL Server, a front-end developer with a static site on her phone, a credit
  union's admin running people, single sign-on and billing, and an agency's platform lead with a Django shop, a Go
  API and a host; `docs/personas/`). Each one was found on screen and
  re-proved there.
  - **Requests tell the truth about how they ended.** A redirect the browser followed shows its 307, not "Aborted".
    A WebSocket that closes when the visitor leaves (`@fastify/websocket`) shows as a 101 stream, and only the time
    to the 101 counts as request time, so it no longer pushes up a service's average and p95.
  - **Secrets stay hidden.** SQL values bound to token, password and email columns are redacted in every SDK, named
    placeholders too, and signed tokens such as `v1.eyJ…` tickets are hidden by their shape.
  - **Alerts.** An email channel no longer vanishes on save; a double-click on Save makes one alert; deleting an
    alert, SLO or check asks first; the form says what an error and a slow query count; a slow-SQL alert opens the
    slow queries first; two-step sign-in comes back to the alert link you opened.
  - **Uptime counts from the first run**, not from when the check was saved. The SLO page says an outage spends no
    budget there.
  - **People, keys and the audit log.** Cancelling an invite asks Keep invite or Cancel invite. Revoking a key in use
    says so and points to Rotate. The audit log shows the date and time, names a cancelled invite, and names a
    revoked key after it is gone. A new key starts on the project you are in.
  - **Retention.** Keeping data for less time asks first and names the date before which data is deleted; the top
    bar shows the new days at once; the page says a project's logs can keep their own days.
  - **Phones and keyboards.** The top bar fits the window; tables that wrap keep whole words; detail page buttons,
    pagers, trace, compare, search and Connect fit 360 px; time charts show only the labels that fit; the HUD's call
    names and axis labels fit. Skip to content, a focus ring and a name on search boxes, and table rows, list items
    and map shapes open from the keyboard.
  - **Plainer words.** An insight's per-request count says when it is an average; Resolve and Ignore say where they
    live on hosts that keep no issue states; Off for AI access and response bodies says how to turn it on; Logs says
    what a search covers; list search boxes filter as you type.
  - **HUD and traces.** The HUD shows the page's own status and names calls by their route; a call's trace opens
    where its browser half lives; a cross-origin API span sits inside the fetch that joined its trace; the HUD can
    sit bottom left.
  - **Trace timing.** "Server code" counts only the database time inside the request, so it matches the timeline;
    database time after the response shows as "N ms after the response".
  - **Email addresses are masked in any text** (SQL params, log lines, attributes) as `[redacted:email]`, in Node
    and .NET alike. `enduser.*` attributes keep theirs.
  - **A project's logs never outlast the plan.** Log days above the plan answer 402 with the plan that allows them
    (Free 14, Team 30, Business 90, Enterprise up to 400), and a downgrade lowers them.
  - **Bar lists fit the name column to the names,** up to 45% of the row, so short names keep wide bars.
  - **.NET and EF Core on SQL Server.** An EF Core save is named INSERT, not SET. A 500 with no exception says
    "HTTP 500", and an exception the developer page or `UseExceptionHandler` caught stays on the request. SQL values
    bound to a SecurityStamp column are redacted in every SDK, and SQL values keep accents and dashes as typed in .NET
    and Python.
  - **Server pages and the HUD.** A Razor page load shows its render and network time, and the HUD updates render
    when the first paint lands. HUD call rows keep the page name when the route ends in `{handler?}`. The HUD makes
    room at the end of the page, so the last button scrolls above it, and it shows on 4xx and 5xx pages too. Its
    Calls heading counts the calls it lists, the page's own request included.
  - **One trace across two origins.** Trusted remotes join an API on another origin to the browser's trace, and the
    trace page says where the server part is. That browser call is an edge on the Services map, and a page load's
    trace takes its status from the server span under it.
  - **Pages read right.** Files served as they are (images, fonts, scripts) no longer bury the pages. The Overview
    Services card keeps Status in view; stat card notes wrap; chart axes step in round numbers. .NET log categories
    are readable. Long names wrap inside table cells. The Services map keeps every number readable and shows a call
    that skips a box. The trace page names the browser "Web App" like every other page. A detail panel opened from a
    row takes focus and gives it back. Signed-out pages and shared links follow the chosen theme. Database insight
    cards fit a phone.
  - **Static sites on a phone.** Pages with no server say so: no "SSR Time", no blank Requests, Database and
    Services, and Rendering shows views by phone, tablet and desktop, the published page script's views included. A
    slow page says why. One page load reads the same total everywhere and fits a phone. An error names the device;
    "No source map found" says what to do, and the Vite plugin no longer ships the maps. The Errors badge counts open
    errors of the chosen service. `?wizelens-hud=on` turns a static site's HUD on for your browser only.
  - **Uptime.** A text check on a JavaScript page says why it fails; one URL cannot be checked twice; an alert can say
    "my site is down". Alert, team, project health and security emails give the time in your zone. Uptime runs stay
    out of the Traces list and its counts, as they do from Requests and Errors (facts version 19: each host rebuilds
    its stats once on start).
  - **Keys.** When a site still sends with a revoked browser key, Sending keys names the site and owners get an email.
    A key can end on a chosen day, and a rotate
    keeps that day. During a rotate the new and old secrets are labeled, and the old one says when it stops.
  - **People, single sign-on and access.** Single sign-on can be the only way in, the owner keeping a password for
    when the provider is down. An invited person who signs in with SSO lands in the org. A person turned off in the
    identity provider loses their open tab within 5 minutes, and a removed person is not let back in by SSO. A link to
    a project you cannot see says so. A read-only role sees no change buttons, and every role reads and exports the
    audit log, which names people by name and email.
  - **Billing.** Buying a plan gives its days at once. Billing shows MB used, the month's projection and each coming
    charge with its date; a spend cap says it is saved; a declined card shows a banner on every page with "Update the
    card"; switching plans lists what you lose. Stripe's two subscriptions (the plan and extra data) are explained.
  - **Sending from a server.** The setup steps include `WIZELENS_ENABLED=true`, and a production app with a hub set
    but WizeLens off says so in its log (Node and .NET). Next.js's own dev telemetry call is no longer an app error. A local address in Services
    says that no traced service answered.
  - **Lists and phones.** Search, like the list boxes, runs as you type. Traces show when each happened, paint
    database time amber (red is for failures), and give the list half the width. Error details stay in view and come
    right after the list on narrow screens. On a phone, filters sit behind one button, stat cards drop "Nothing to
    compare", and Alerts, Sending keys and Services rows put their numbers on one line, with no sideways swipe. Alert
    rows keep the urgent action and Edit, the rest under More. Scrolling tab rows show that they scroll; buttons are
    big enough for a thumb.
  - **Plainer words.** Number cards with nothing to compare say so quietly. Logs counts "Error Lines". Compare's
    Total says it adds the render. A page load with no server of yours splits its time by the browser's own clock.
    The trace header says "HTTP calls out". Local Connect names the option behind each setting. Shared links carry the
    site's name and no sign-in links; times after midnight show the date.
  - **Django, Go and hosts.** The Python docs' Django command starts the app. Django requests show their method and
    path once ("GET /invoice/1"), and a 4xx log line stays inside its request. A Go service sends runtime metrics
    (`go.memory.used` and others) every 30 seconds. Fullest Disk shows that disk's size and mount; a host's whole row
    opens it; empty Hosts and Kubernetes each name the recipe that fills them.
  - **Charts, uptime and status pages.** Chart line names show only what differs between lines, and wrap inside the
    card. Uptime does not count checks that have not run as down, and the uptime runner is not listed as a service.
    A status page says "was down for 4 min, from …". Security says "1 service".
  - **Running the org.** Organization › Tags says tags belong to one project. The audit log names the person user
    sync turned off or deleted. The app consent screen keeps your picks through the safety sign-in. Shared links name
    what they show and who they are for. Switching project clears the other project's service filter. Devices lists
    where you are signed in without a fresh sign-in; signing one out still asks for one.
  - **Sign-in and account.** "Start free" opens sign-up. A cloud with no mail never says "a link is on its way", and
    the second email-change link works. Sign-in errors use plain words; "Too many requests" says how long to wait.
  - **Site and docs on a phone.** Docs pages and tables fit 360 px; code boxes and wide tables scroll by keyboard;
    dark blue and red buttons are readable; Pricing's plans that do not fit stay readable; menus have distinct names.
  - **Every screen readable, by eye and by keyboard.** Grey, red, green, amber, chart and tag text pass contrast in
    both themes. Links inside sentences are underlined. Stack traces, code boxes and wide tables take a Tab stop when
    they scroll; blank headers say what their column holds. The service map's boxes and arrows reach screen readers.
    On a phone a table's buttons stay at its right edge, and a detail page's header buttons wrap. An address for a
    tab the page does not have says so, not opens another tab silently.

### Added

- **The collector chart is published.** `helm install wizelens-collector
  oci://ghcr.io/brandonkorous/charts/wizelens-collector` installs the host and Kubernetes collector with no clone of
  this repo. Each release pushes it beside the inject chart, at the same version; CI lints and renders it.
- **ASP.NET Core on .NET 8 and 9.** Every WizeLens .NET package is built for .NET 8 and .NET 10 (.NET 9 apps use the
  .NET 8 build). On .NET 8, WizeLens publishes the runtime numbers .NET 9 has built in (CPU, memory, heap, GC pause
  time, thread pool), under the same names, so the runtime panel is the same. CI runs the .NET tests on both. The
  no-code startup hook is still the .NET 10 build.
- **Sales tax and VAT on cloud plans, through Stripe Tax.** Checkout asks for the billing address and an optional
  business tax ID, and Stripe adds the right tax on top of the plan and the extra GB. `stripe-setup` gives every
  product the tax code for business SaaS and every price an "exclusive" tax behavior (it adds them to products and
  prices made before), and says when Stripe Tax still needs the head office address. New plan and usage subscriptions
  use Stripe's flexible billing mode.
- **Every long table has pages.** About 70 tables that showed a whole list, a silent top 10 to 200, or a "View all"
  toggle now page like Requests do: "1–15 of 230", page buttons, and 15 / 30 / 50 / 100 per page. The pager shows
  once a table has more rows than one page. The page sits in the address, so a link or the back button keeps it.
  - **Telemetry lists page on the server,** so no row is lost past a cut: insights, security risks, rendering routes
    and components, log patterns, database table hotspots, a service's endpoints and errors, an endpoint's queries,
    calls, and errors, and a user's errors and newest requests. Click a column to sort the whole list, not one page.
  - **Settings, infrastructure, and trace tables page in the browser:** keys, members, invites, projects, tags, apps,
    sessions, alert rules, SLOs, uptime checks and incidents, hosts, pods, workloads, services, registry, and the
    trace tabs. Import previews and rotated keys page inside their window.
  - **Alert notices** on the Alerts page and on each rule page, and the **audit log**, page on the server. "Load
    older" is gone. `GET api/orgs/<org>/audit` takes `offset`, and `GET api/orgs/<org>/audit/count` gives the total.
  - **Search** steps through results with Previous and Next: "51–100 of 390+ requests". Export saves every result
    loaded so far.
- **A page that prefetches all its links no longer shows a burst of failed calls, whatever SDK sent it.** Browser
  SDKs before 0.3.0-alpha.13 recorded a Next.js router prefetch (`?_rsc=`) that the browser dropped as
  `FetchError: Failed to fetch`. When the cloud and hubs read a trace, they now mark such a fetch as a prefetch
  (`wizelens.browser.prefetch`), with no error and no exception, as newer SDKs do, so it stays out of the Web App row
  and its errors.
- **Next.js 16's preload of edge routes is not an error.** At start, Next preloads every route and ignores the ones it
  cannot load ("Intentionally ignored because this is a preload step"). For an edge route that is a
  `MODULE_NOT_FOUND` for `.next/server/app-edge-has-no-entrypoint` on a `load route module` span outside any request.
  The cloud and hubs drop that exception and its error status when they read the trace. Another missing module, or the
  same one inside a request, is still an error.
- **p95 for every query shape** on Database and on each query page, and in the CSV export. Stats rebuild from stored
  traces on start, with no migration.
- **Database says what "slow" means** ("Slow means ≥ 250 ms · Change") and links to where the limit is set.
- **Rename a project** from Organization › Projects; the audit log keeps the old name.
- **The React and Next.js page of the site has a Next.js setup button,** and the docs say which setting names a
  service's environment.
- **Uptime outages on the SLO page.** A banner lists the outages in the window, and both SLO charts draw them as red
  bands, so a time a service answered nothing never reads as a time it did well.
- **Errors by browser.** Browser errors and page views carry `user_agent.original`; an error group lists every
  occurrence by browser ("Chrome on Windows"), with a "Not recorded" row for older SDKs.
- **A time a service sent nothing is a red band, not zero requests.** The cloud keeps the minutes each service sent
  anything (a batch or a heartbeat). On Services and a service's page, two or more silent minutes draw a
  "not sending" band and break the request line. `GET api/projects/<id>/service-gaps` lists them. Migration 29.

## [0.3.0-alpha.13] — Settings by task, and numbers that match reality

### Added

- **Import many projects at once, each with its own sending key.** Under **Organization → Projects** or **Connect →
  Sending keys**, choose **Import from a file**: drop an Excel sheet (`.xlsx`), a CSV, JSON, or a plain list of names,
  up to 5000 rows. Columns are `name`, and if you like `kind` (ingest or browser), `sites` (for browser keys), and
  `key name`. Each row makes one key, so a project with many services takes one row per service, each with its own
  key name. WizeLens shows what it will make, row by row, and makes nothing while a row is wrong. A name that is
  already a project gets a new key, not a second project. The new keys are shown once: download them as CSV or JSON, or
  copy them, before you close. The file is read in your browser. Scripts can call `POST /api/orgs/<org>/projects/import`
  with up to 500 projects at a time.
- **Work on many items at once.** Lists have tick boxes; pick rows (or every row shown) and use the bar above the list:
  - **Sending and read keys:** rotate many (the new secrets are shown once, to download) or revoke many. A filter finds
    keys by name, project, or kind.
  - **Errors, insights, and security risks:** resolve, ignore (for a while or for good), reopen, or assign many in one
    go, on the cloud and on the hub.
  - **Alerts:** make one rule in many projects at once (pick them, or select all); mute, unmute, turn on or off, or
    delete many rules. The alert form opens in its own window.
  - **Thresholds and hidden keys:** copy one project's settings, and if you like its data retention, to many projects.
  - **Uptime:** import many checks from Excel, CSV, JSON, or a list of URLs; run now, pause, resume, or delete many.
  - **Members:** invite many people from a list or a file, with a role per row, and download their invite links;
    change the role of many members, or remove them.
  - **Projects:** filter the list; clear the data of many projects, or delete them.
  - **Shared links:** revoke many.
- **API calls for many items.** `POST /api/orgs/<org>/keys/rotate` and `.../keys/revoke` take `keyIds`;
  `.../alerts/copy` takes a rule and `projectIds`; `.../alerts/bulk` takes an action and rules; `.../settings/copy`
  takes `from`, `projectIds`, and `parts`. Issue changes take `keys` in place of `key`. Each takes up to 500 at a time.

### Changed

- **Forms open in their own window.** New project, new sending or read key, the import, inviting someone, project
  access, a new identity provider, a new SCIM token, a new or changed uptime check, and a new or changed alert now open
  over the page. The list
  behind them stays as it was, and Escape or the close button closes them.

- **Team and Settings become pages by task.** The menu's Manage group now has **Connect** (setup steps, server setup,
  sending keys, AI read keys, and add-on options), **People & access** (members, project access, single sign-on, user
  sync, connected apps, shared links, and the audit log), and **Organization** (projects, data retention, thresholds
  and hidden keys, tags, billing, and the name). A hub or a single app keeps a **Settings** page for what it has.
- **Connecting a service is one page.** On the cloud, step 1 of Connect makes the sending key right there, so you no
  longer go from Settings to Team and back.
- **Data retention has one place.** Organization, Data retention holds the longest any project keeps data and, for
  each project, how long its traces and logs stay. Thresholds and hidden keys has its own project picker, so it no
  longer depends on the project chosen at the top.
- **Your own preferences live in Account.** Theme, time range, time zone, and clock are under Account, Preferences,
  also one click from the user menu. Your AI apps are "My apps", so they are not mixed up with the organization's
  "Connected apps".
- **New organization** is in the organization menu at the top. Old `#/team/...` and `#/settings/...` links, in emails
  and bookmarks, open the new place.

### Fixed

- **The cloud shows data again under heavy load.** Its ClickHouse store ran out of memory, so pages loaded empty, new
  data was refused, and the nightly backup failed. Loading whole traces now reads only the traces asked for, which uses
  about a twentieth of the memory, and the store has 6 GiB in place of 4 GiB.
- **Pages with the 30 day range no longer fail for most of each hour.** A named range such as 30d snaps its start to a
  whole hour, which could put it up to 59 minutes before what a project keeps, and the cloud and the hub then refused
  it with "This time window starts before these projects keep data." Only a custom from-to window is checked against
  retention now.
- **Cancelled browser calls and prefetches are not errors.** A fetch or XHR that the app aborted, that the page cut
  off as it was hidden or closed, or that failed while offline is marked `wizelens.browser.cancelled` with no error
  and no exception. Next.js router prefetches (`_rsc=`, `RSC: 1`, `Next-Router-Prefetch: 1`) are marked
  `wizelens.browser.prefetch` and never fail. Neither counts in the Web App row or its latency. A real network failure
  is still an error, now with its real type (`TypeError`) in place of `FetchError`.
- **A page opened long after the server answered no longer stretches that request to hours.** A request without a
  browser call is timed by its entry server span, not the whole trace. Server-Timing now carries `wl-start` (Node and
  .NET), and the page starts its own trace when it opened more than 5 minutes after that, or came from a cache.
  Browser spans that start more than 10 minutes after their server answer are left out of the trace, so data from
  older SDKs is fixed too.
- **A deliberate 503 no longer shows up as an error through the framework's own span.** When the request's server span
  is marked expected, a span of the same service that only repeats the 5xx (Next.js `BaseServer.handleRequest` with
  `error.type: 503`) and has no exception is not an error: not in error groups, request errors, trace status, or
  findings.
- **Next.js control flow is not recorded as exceptions.** `NoFallbackError`, `NEXT_NOT_FOUND`,
  `NEXT_HTTP_ERROR_FALLBACK;*`, `NEXT_REDIRECT*`, `BAILOUT_TO_CLIENT_SIDE_RENDERING`, and `DYNAMIC_SERVER_USAGE` are
  dropped from spans (with the error status they caused) and from `onRequestError`. A Better Auth `APIError` that
  answered 4xx is not an exception either.
- **Problems no longer snowball, and their ids no longer collide across projects.** Anomalies join one problem only
  when their times overlap, and a problem's starts span at most the near window, so a day of small anomalies is no
  longer one 24 hour problem. Problem ids include the projects read, so two projects never share one. Old problem
  links open the nearest problem by time.
- **Next.js middleware no longer names requests "GET middleware GET".** The Node add-on takes a route from the
  framework only when it is a path; otherwise it uses `next.route`, else the shape of the path (`/orders/{}`).
- **The MCP `search` tool puts tags on each result.** Each item's `tags` now holds the tag rules it matches, next to
  the tags the app set. The separate `tags` map, keyed by "trace id + space", is gone.
- **Streams no longer count as slow requests.** Server-sent events, MCP streams, and upgrades stay open for minutes on
  purpose. A server span is a stream when the Node or .NET add-on marks it (`wizelens.stream`, with
  `wizelens.stream.first_byte_ms`), it answered `text/event-stream`, or it answered 101. Its request time is its first
  byte, so a service with streams keeps a true average, p95, and status. A client that closes a stream does not abort
  it. The Service and Endpoint pages show a new Streams figure: how many opened, and how long they stayed open. Old
  data is fixed when its stats are rebuilt.
- **Uptime checks no longer count as app traffic or errors.** A check run is now a span of category `uptime` with no
  exception event; the reason stays in its status message and log line. Requests, Services, error groups, the
  Overview, and Problems skip every run, also runs written before. The Uptime page reads new `up` and `up.chk` stats.
  The stats version moves to 12, so hubs and the cloud rebuild their stats once after the update; pages fill back in
  as the rebuild runs.
- **HTTP status errors no longer merge into one group per service.** A failed request with no exception ("HTTP 503")
  is now grouped by its status and endpoint (`site|HttpError|503|GET /robots.txt`), not one "HTTP #" group for every
  route. A state set on the old group (resolved, ignored, assigned) carries over to each group split from it until you
  change that group. The stats version moves to 13, so hubs and the cloud rebuild their stats once more.
- **An endpoint has one name on every page.** Requests, Services, the Endpoint page, security findings, and the MCP
  `group_requests` tool now name an endpoint by its route, else by the shape of its path without the query
  (`GET /api/live/{}`). A route-less request no longer shows its raw path with ids on the Service page, and a new
  query key no longer makes a new endpoint. Old data is renamed when its stats are rebuilt (stats version 13).
- **Node services report a release without extra setup.** When `release` and `WIZELENS_RELEASE` are not set, the Node
  add-on now reads `OTEL_SERVICE_VERSION`, then the commit a host or CI sets (`SOURCE_VERSION`, `GIT_SHA`,
  `GIT_COMMIT`, `VERCEL_GIT_COMMIT_SHA`, `RENDER_GIT_COMMIT`), then `npm_package_version`, then the version in the app's
  own `package.json` (found from the started script or the working folder, never a package's). Started as
  `node server.js`, a service used to report no release at all. The HUD tag the add-on injects carries the server's
  release (`data-release`), and the Connect setup steps show `WIZELENS_RELEASE`.
- **Each web app can have its own name in place of "Web App".** Set `service` in `lens({ service })`,
  `<WizeLensProvider service>`, or `data-service` on the script tag, and the app's Services row, errors, console lines,
  service map, and trace layers show "shop-web (browser)". Spans keep the service `browser` and carry the name as
  `wizelens.browser.app`. On the cloud, a page that sets no name shows under its browser key's name. The HUD tag the
  Node add-on injects names the app after its server ("api (browser)"). Data sent before, and apps that set no name,
  still show as "Web App". Request lists filter every browser app as one "browser" service.
- **Fewer false security findings.**
  - A long session cookie no longer shows as "missing HttpOnly, Secure": the Node add-on hides Set-Cookie values
    before it cuts a header to 1024 characters, so the flags stay.
  - The `baggage` header is no longer scanned for secrets, so a Sentry `sample_rand` is not a "card number in span
    data".
  - Behind a proxy (the request has `Via` or `X-Forwarded-*`), a missing Strict-Transport-Security,
    X-Content-Type-Options, or X-Frame-Options is info, "may be set at the edge", since the proxy can add it after
    WizeLens saw the answer. A missing Content-Security-Policy is still a warning.
  - A `Content-Security-Policy-Report-Only` header is "CSP in report-only mode" (info), not a missing CSP.
  - The Node add-on reports the packages the app can load: its `dependencies` and theirs, not dev tools such as
    vitest or esbuild left in a pnpm store.
  - A `SELECT set_config(...)` run once per transaction (row-level security setup) is named "Session setup", with
    info severity, not an N+1 query.
- **More security findings that were not real are gone.**
  - `traceparent` and `tracestate` are not scanned for secrets, so a 16-digit span id is no longer stored as
    `[redacted:card]` (which also broke the stored header). Node and .NET.
  - "An admin route answered without credentials" now counts any request header named like a credential
    (`*-token`, `*-auth`, `*-secret`, `*-key`, as well as Authorization and Cookie), or a redacted one, so a cron route
    called with `X-sparx-Internal-Cron-Token` is not open.
  - Auth guessing counts a 401 or 403 only on a sign-in path or when the request sent credentials. A check such as
    Caddy's on-demand TLS `GET /internal/domain-check`, refused with no credentials, is not guessing.
- **Googlebot's renderer and other sites' scripts no longer make a web app look slow or broken.**
  - The browser script marks every span from a crawler's renderer or a driven browser (Googlebot, HeadlessChrome,
    `navigator.webdriver`) as `wizelens.browser.bot`. Those spans, and the browser spans of any request a bot's user
    agent made (so older data too), stay out of the Web App row, its p95, and the Problems built on it.
  - A trace keeps one span per span id, so a renderer that sends the same span twice does not double it.
  - A browser error whose stack frames are all on other sites (an embedded Google sign-in) is tagged `third-party`
    and is never critical.
  - Request, trace, and span ids (`wizelens.request.id`, `trace_id`, `span.id`) are not scanned for secrets, so their
    digits are no longer stored as `[redacted:card]`. Node and .NET.
- **Render insights count what people saw.**
  - A page Chrome prerendered is timed from when it was shown (`activationStart`), not from when it was rendered
    ahead, and is marked `wizelens.page.prerendered`. The browser script sends no errors while a page is still
    prerendering.
  - Page views from a bot's renderer (by the page's own mark, or the request's user agent, such as bingbot) stay out
    of render routes, phases, and insights.
  - Routes are keyed by host and route (`mypiggles.com/`), so two sites that share a route are no longer one row.
    Render insight keys change with them; render stats fill in again after the rebuild.
- **Uptime failures say where they stalled, and one blip no longer opens an incident.** Each run times every request
  it makes, redirects included: DNS, connect, TLS, and first byte, kept on the run's span as `wizelens.uptime.hops`.
  A failed run's reason names the last URL and the phase it was in ("Timed out after 10 s at
  https://getpiggles.com/sign-in (waiting for the first byte)"). A failed check is tried once more on a fresh
  connection before it counts, so a check goes down, and an incident opens, only after two failures in a row. Hubs
  and the cloud both.
- **Calls inside the cluster are named as such and no longer raise Problems.** A call to a dotless host (`http://api/`)
  or a cluster DNS name (`api-rest.sparx-prod.svc.cluster.local:3000`) shows as "api-rest (in-cluster)" in Services
  and on the map, not as an outside service. Its traffic follows the app's, so it no longer drives "Traffic above
  normal" or "p95 above normal" Problems of its own.
- **Bots and scanners no longer make critical errors or Problems.** When stats are built, a request is a bot's when
  its user agent is a crawler or scripted client, or its path is one only scanners ask for (`/.env`, `/wp-*`,
  `/.git/`, `/.srcgraph/`, `debug.log`). Its errors are never critical; each error group counts how many came from
  bots, and a group of only bot hits shows "Bot-only" in place of "Error". Services rows count bot requests apart, and
  "Traffic above normal" Problems count only the rest, so a burst of `GET /.env` is no longer a Problem.
- **Counts and ids are no longer taken for card numbers.** A digit run is redacted as `[redacted:card]` only when it
  has a real card brand's prefix and length (Visa, Mastercard including 2221-2720, Amex, Diners, JCB, Discover,
  UnionPay) and a valid Luhn sum. Digits that are part of a decimal number (`0.4111…`), that follow a count or id label
  (`"remaining_count": …`), or that sit under a count, size, time, or id attribute key (`*.count`, `*.id`, `*_ms`) stay
  as they are. This ends the false "Card number in span data" finding on a count such as AgConnect's founder slots.
  Node and .NET.
- **Scanners that hide their paths with percent codes count as bots.** A path is decoded (twice, for `%2500`),
  stripped of control characters such as `%00`, and its slashes collapsed before the scanner-path match, so
  `/%00.env.swp` or `/%2e%67it/config` is a bot request like `/.env.swp` and `/.git/config`: its errors are bot-only
  and not critical, and it stays out of traffic Problems.
- **Settling and the services page stay fast as data grows.** When a trace gets more data, the cloud now finds the rows
  it wrote before in one small lookup, where it used to search the whole project (up to 90 seconds). Trace and span
  counts, environments, and project health read small hourly totals in place of every trace. A trace that two projects
  share still counts once.
- **Search suggestions for `@` attributes answer at once.** Attribute keys and values come from hourly counts, where they
  used to join every attribute row (one took 22 minutes). The cloud rebuilds its stats once after the update, so older
  data shows in them too; pages fill back in as the rebuild runs.
- **The cloud's ClickHouse disk is twice as fast.** It is now 128 GiB (Azure P10: 500 IOPS, 100 MB/s), where 64 GiB
  (P6: 50 MB/s) made busy reads wait for the disk. The deploy grows the disk in place when its size in
  `deploy/k8s/base/clickhouse.yaml` grows, without a restart.
- **Settling reads far less to load a trace.** A trace's spans and logs sit in several parts of the table, and each
  part used to be read for every trace. A bloom filter on the trace id now skips the parts that do not hold it, so a
  batch of 200 traces reads about a quarter of the 7 million rows it read before (over 1 second). Older data gets the
  filter once, in the background, after the update.
- **A Next.js `notFound()` or `redirect()` is not an error, whatever SDK sent it.** The cloud and hubs now drop
  control-flow exceptions when they read a trace: `NEXT_HTTP_ERROR_FALLBACK;*` (404, 403, 401), `NEXT_REDIRECT*`,
  `NEXT_NOT_FOUND`, `NoFallbackError`, and a Better Auth 4xx `APIError`, matched by type, message, or digest, with or
  without an `Error:` head. The error status they caused goes too, so the span and its request count by their HTTP
  status (a 404 page is a 404, not an exception). Before, only the Node add-on dropped them, so apps on an older add-on
  showed every not-found page as an exception. The rule lives in core and the Node add-on uses the same one. Stats
  already built keep their old counts; new traces count the new way.
- **React commit counts match what the app rendered.** `wizelens.react.commits` counted every commit React reported,
  also the ones where no component of the app re-rendered (the root rendered again with the same tree, as the Next.js
  router does, or a commit that only touched framework fibers). A page could show 620 commits next to about 100
  component renders. The React add-on now counts a commit only when it rendered at least one app component, so commits
  are never more than renders. Component render counts were right and do not change.

## [0.3.0-alpha.11] — Clearer hub warnings, and HUD findings first

### Changed

- **The hub warning names the cause.** An app that could not send to the hub always said "Could not reach the hub",
  even when the hub answered and refused it. Now it says the hub needs a key or refused the key (`401`, `403`), asked
  to slow down (`429`), answered with another status, or could not be reached at all.
- **The HUD details lead with what to fix.** Errors, insights, and security risks now come before the page's calls,
  so you see them first. The calls follow, and new calls still land at the end.

## [0.3.0-alpha.10] — Static sites and postgres.js

### Added

- **Browser keys for static sites.** A site with no WizeLens server (a static export, a CDN page) can now send page
  views, fetch calls, errors, and console lines straight to WizeLens Cloud. Make a browser key (`wl_bk_…`) on the
  Team page and list the sites that may use it; then pass `endpoint={cloudEndpoint(key)}` in React, Vue, Angular,
  Svelte, or plain JS, or put `data-key` on the script tag. The key is public by design: it sends only browser spans
  and console lines, only from its sites, and reads nothing. Change a key's sites in place with **Sites**.
- **postgres.js.** `instrumentPostgresJs(wizelens, sql)` traces every query of the `postgres` package, with the final
  SQL, rows, and parameters. Drizzle on postgres.js is traced by `instrumentDrizzle`, transactions too, and the auto
  install picks up postgres.js with no code.

## [0.3.0-alpha.9] — The HUD shows the page

The HUD card shows the page you are on and holds still on busy pages, like Glimpse. It adds up the page and every
call it makes, and the details panel lists each call as it happens.

### Changed

- **The HUD card is the page, like Glimpse.** It showed one request at a time and jumped to each new call. A page that
  loads its panels and status with many small calls changed it so fast that you could not read it. Now the card shows
  the page you are on, such as `GET /orders`, and holds still. Total and Render are the page load. Server and Database
  add up the page and all its calls; the tips say how many. SQL, insights, and errors cover the page and all its calls,
  Fetch counts the calls the page made (`fetch` and XHR, any method), and the card takes the worst color among them.
  The HUD keeps the page's calls after they leave the recorder's short list, up to 2,000 per page, and a call's server
  stats still count when they come after it left the list (`recorder.getServerStats`).
- **The details panel lists the page's calls.** Every call is on one timeline with its query count, and new calls land
  at the bottom as they happen. Click a call to open its trace. Errors, insights, and security risks come from the
  calls that have them. The page's time and split stay at the top and "This page" stays at the bottom; only the calls
  scroll, and a list scrolled to its end keeps new calls in view. "Page load" is the card's Total, so the two match;
  LCP shows for full page loads only.
- **A route change starts a new page.** `history.pushState` and the back and forward buttons start one; a new query
  string on the same path does not. Its Total runs to the end of the calls that loaded it, and calls the tab repeats,
  like a status poll, do not count. Live follows the page you are on. Settings clears the page's calls.
- **Pause and play.** The live button is now pause and play, not a bolt. Pause holds what you see: new calls and pages
  wait until you press play. The settings button is now a gear.

## [0.3.0-alpha.8] — The HUD on every stack

The in-page HUD now shows in every web app: on the pages your .NET or Node app renders, with no code, and in React, Vue,
Angular, Svelte, and plain JS (docs/HUD-PLAN.md). wizelens.com and its docs match everything WizeLens does, with real
screenshots, and the HUD panel counts like the card.

### Added

- **The HUD on every stack.** One HUD, `<wizelens-hud>`, now lives in `@wizeworks/lens-browser`, with its styles in its
  own shadow root, and every browser package shows it. In development, the .NET and Node add-ons put it on the HTML pages
  your app serves, with no code and no browser package: Razor Pages, MVC views, static `.html` files, and pages from
  Express, Fastify, Koa, Hono, NestJS, and `node:http`. Like Glimpse, the HUD leads with the page's own request, the one
  the server rendered, with its server time, queries, and insights. The add-ons serve the script at `{base}/wizelens.js`
  and add its tag before the last `</body>` of each full `200` `text/html` page. Page loads reach the app without `Accept-Encoding`, so a
  compressing layer sends them plain and they still get it; with `UseResponseCompression()` before `UseWizeLens()`, .NET
  pages stay compressed too. A page has one HUD: when your app starts WizeLens, its instance takes over from the one the
  server put in. Turn it off with `hud: false` (Node), `o.Hud = false` (.NET), or `WIZELENS_HUD=false`. In the browser,
  `hud: "auto"` shows it when the server's read API answers; the script tag takes `data-hud` and `data-slow-ms`. The
  gateway-api and orders-api samples serve a page at `/` that shows it.
- **wizelens.com shows the whole product.** Every page and doc was checked against the code. New docs pages for Search
  (the full search language), Errors, Releases, Users, Alerts, SLOs and Apdex, and Dashboards; the dashboard docs follow
  the new menu, with every page and which host has it. The home page adds Tags, Users, Uptime, and SLO tiles, an Auto
  install tab, all 18 MCP tools, and real screenshots of today's dashboard and of the HUD. The Cloud page covers single
  sign-on and SCIM, account security, Problems, uptime and status pages, SLOs, Security, and Hosts and Kubernetes. The
  privacy, security, and terms pages cover WizeLens Cloud at app.wizelens.com.

### Changed

- **`lens-browser`, Vue, Angular, and Svelte show the HUD** when the server's read API answers (`hud: "auto"`, the
  default), as it does in development, and stay hidden against a send-only server. `hud: true` always shows it;
  `hud: false` hides it and reads nothing back. `readServer` follows `hud` unless you set it, and `slowMs` sets the
  orange line.
- **React's HUD is the shared one.** `WizeLensProvider` mounts the same `<wizelens-hud>` every stack shows. Its props
  (`hud`, default `true`, and `slowMs`) and the HUD's saved settings stay as they were.

### Fixed

- **The HUD panel's counts match the card.** The panel listed errors and security risks under "Insights", so it said
  "Insights · 4" next to a card with 3 insights. It now shows Errors, Insights, and Security risks apart, each with a link.
- **The version at the foot of the menu** opens the changelog at that release, and the Docs and changelog links end in `/`.
- **lens-cli** names the cloud as `https://app.wizelens.com` in its README and help, and `--release` lists
  `npm_package_version` among its defaults.
- **wizelens.com.** The Cloud page no longer scrolls sideways on a phone, docs search finds words in every section of a
  page, and the changelog page shows each group (Added, Changed, Fixed) as its own heading.

## [0.3.0-alpha.7] — Security from real traffic

A Security page finds the risks that slip past pull requests and tests, from the traffic your app really serves, and
maps each one to the OWASP Top 10:2025 (docs/SECURITY-PLAN.md).

### Added

- **The Security page.** SQL built from request input, missing security headers, version headers, loose CORS, cookies
  without `Secure` or `HttpOnly`, secrets in URLs, plain HTTP calls, SSRF, open admin routes, open `.env` and debug pages,
  stack traces in error answers, secrets in logs and answers, and repeated failed sign-ins. Each risk has its evidence,
  endpoints, users, how to fix it, an example trace, issue states, and "New in" a release. The OWASP grid filters by
  category. CSV export, Ctrl+K hits, and a **Security risks** list on every trace.
- **Known-vulnerable packages.** Every SDK (Node, .NET, Python, Java, Go) sends the names and versions of its packages
  once at start; the hub and the cloud check them against OSV and list each version with advisories, its CVEs, and the
  version that fixes it. Only names and versions leave your machine. `WIZELENS_PACKAGES=false` and `--no-osv` turn it off.
- **MCP `find_security_issues`** on the Node add-on, the hub, the cloud, and the .NET add-on.
- **Alert metric "New security risks".**
- **The same rules in .NET and Node,** on shared test cases (`docs/security-vectors.json`).
- **Answers you expect.** A 5xx your app sends on purpose, such as a paused site's 503 "come back later", no longer counts
  as a failure. Send the response header `X-WizeLens-Expected: 1`, or call `wizelens.expected()` (Node, Next.js) or
  `WizeLensRequest.Expected()` (.NET), or set `wizelens.expected` on the server span (Java, Python, Go). Error rates,
  failed requests, error groups, problems, alerts, health, and search all leave it out; its status stays, so `status:5xx`
  still finds it. An exception inside it still counts. The browser package reads the header too, and the Node add-on
  exposes it to the page. The samplers in Go, Java, and Python do not keep a trace only for an expected error status.
- **A page for every stack at wizelens.com.** Vue, Angular, Svelte, Java, Python, and Go join Node, .NET, and React, in the
  menu, the footer, the sitemap, share images, `llms.txt`, the home page, and the install tabs. The Java and Python docs say
  how to install until the packages are on Maven Central and PyPI.

### Changed

- **A calmer menu.** The dashboard menu is in sections (Investigate, Infrastructure, Analyze, Monitor, Manage) under small
  headings. Click a heading to fold it; the menu remembers, and a folded section still shows the page you are on. On a
  phone the bar has Overview, Problems, Requests, Errors, and **More**, a drawer with every other page and your saved views.
- **Docs and version at the foot of the menu.** The foot shows a Docs link and the version of your hub, cloud, or add-on,
  which opens this changelog. It replaces the WizeWorks tagline.
- **The Security page** shows the package check line inside the OWASP panel, under the tiles.
- **Redaction keeps the evidence and hides more.** `Set-Cookie` keeps each cookie's name and flags, URL queries keep their
  keys (`token=[redacted]`; Node and the browser now redact query values before they send, and the hub and the cloud do
  it for Python, Java, and Go), and JWTs, cloud and API keys, private keys, and card numbers inside any value or log line
  become a typed marker such as `[redacted:jwt]` (`docs/redact-vectors.json`).
- **More headers.** The Go SDK captures response headers, and the Java SDK captures the security headers.
- `FACTS_VERSION` 11: hosts rebuild their stats once, so answers marked as expected leave the error counts.

### Fixed

- **`get_timeseries` gives whole counts.** Over a window where one stored bucket spans two points, such as 24h in
  48 buckets, a point could say 10.4 requests. Each point now has a whole number of requests and errors, never more
  errors than requests, and the points add up to the totals.
- **Cloud migration 24 on a managed Postgres.** An app user that may not create roles no longer stops the migration: the
  admin makes the `wl_reader` role first (`deploy/k8s/jobs/db-role.sql`), and the migration says so if it is missing.

## [0.3.0-alpha.6] — Who your users are

The Users page shows names, and front ends that call an API in another project now see their own users.

### Added

- **User names on the Users page.** `setUser(id, { name })` in the Node add-on and the browser, and `<WizeLensUser id name />`
  (or the `user` and `userName` props of `WizeLensProvider`) in React, send `user.full_name`
  next to `enduser.id`; the Users list and a user's page show the name, with the id under it. Other SDKs can set
  `user.full_name` (or `user.name`) on the span. A project that lists `user.full_name` in its Redacted keys keeps ids only.
- **The user from the browser.** A request whose server span has no user takes it from a browser span of the same trace,
  so a front end that names the user only in the browser fills its Users page.

## [0.3.0-alpha.5] — Tested on the real libraries

The add-ons now run against real Redis, MongoDB, Elasticsearch, SQS, BullMQ, NestJS, GraphQL, axios, and Vue in CI,
and three bugs that this found are fixed.

### Fixed

- **Tested against the real libraries and servers.** A new CI job runs the Node add-on against real Redis, MongoDB,
  Elasticsearch, an SQS server, BullMQ, NestJS 12, GraphQL 17, and axios, in code and with the auto install; the .NET add-on
  against real Redis, MongoDB, and Elasticsearch; the Vue plugin against real Vue and Vue Router. Fixes found that way:
  `instrumentNest` failed on Nest's app (a Proxy that refuses new properties); graphql 17 operations were not traced (they now
  come from graphql's own tracing channels, which also covers ES module apps); the auto install missed the Elasticsearch 9
  client in ES module apps.

## [0.3.0-alpha.4] — Teams, problems, and every stack

Teams, roles, and billing on the cloud; SLOs, alerts, uptime checks, and status pages; Problems that find what is above
normal and why; logs outside requests; Java, Python, Go, and browser frameworks as first-class SDKs; exact traffic and more
tools for AI agents; and a 4xx answer is no longer a failure.

### Added

- **More libraries and frameworks (SDK coverage).** Node: Redis (ioredis and node-redis), MongoDB, and Elasticsearch on the
  Database page and in N+1 and duplicate insights, with no values stored; BullMQ and Amazon SQS spans that carry the trace
  from sender to worker; outgoing `node:http` / `node:https` calls (axios, got, the AWS SDK) like `fetch` (`instrumentHttp`);
  NestJS requests named by route template with controller and handler, and exceptions from guards and pipes; GraphQL
  operation spans, and each operation as its own endpoint (`POST /graphql (GetOrders)`). .NET: `WizeLens.Redis`,
  `WizeLens.MongoDB`, and `WizeLens.Elasticsearch`. Browser: `@wizeworks/lens-browser` (plain JS, one script tag),
  `@wizeworks/lens-vue`, `@wizeworks/lens-angular`, and `@wizeworks/lens-svelte`, with XHR tracing; the React package now
  builds on lens-browser with the same API.
- **AI tools (MCP):** `get_page` reads any dashboard page (services, endpoints, error groups, database, insights, users,
  and more) with its filters, `get_alerts` lists alert rules and events (channel secrets left out), and
  `find_n_plus_one` groups N+1 patterns over the whole store. The hub answers `list_projects` and a `project` argument
  when it holds several projects, like the cloud, and its store searches add only traces not indexed yet instead of
  the newest 2000. The in-app Node add-on gets `get_overview` and `get_page` from its own traces.
- **Project settings.** Each project sets its own slow query and N+1 thresholds, more redacted keys, and a shorter
  retention, in Settings → This project (hub and cloud). New hub start options `--slow-query-ms`, `--n-plus-one`, and
  `--redact-keys`; cloud `--slow-query-ms` and `--n-plus-one`.
- **Roles per project.** A member or viewer can have more, less, or no access to one project (Team → Projects → Access).
  No access hides the project in lists, cross-project traces, connected apps, digests, and MCP.
- **API keys** can expire, keep to scopes (ingest: traces, logs, metrics; read: API, MCP), and rotate with a 24 hour grace
  period for the old secret.
- **Audit log** pages back through all history and filters by action and by person; the export follows the filters.
- **`get_timeseries` and `group_requests`, exact traffic for agents** (hub and cloud). `get_timeseries` gives requests,
  errors, error rate, average, and p95 per bucket (16, 24, or 48) for every request, one service, or one endpoint.
  `group_requests` gives each endpoint's count, errors, error rate, average, and p95, sorted by any of them. Both read the
  stats tables, so the numbers are exact over any range, or a custom `from`–`to` window, and not a sample of recent
  traces. Without `project`, a reader of several projects gets them all. The new `traffic` page model answers both.
- **Plans and billing for the hosted cloud** (off unless the cloud starts with Stripe keys, so self-hosting stays free and
  unlimited). Free (10 GB a month, 14 days), Team ($29, 50 GB, 30 days), Business ($99, 150 GB, 90 days, SSO, SCIM, audit
  export), and Enterprise (set by hand). Every plan has unlimited users, alerts, MCP, and share links, and there is never a
  seat fee. Usage is the request body as sent, counted per organization per day. Free stops at 10 GB with a 429 until the
  1st; Team and Business keep going and bill extra GB in steps ($0.30, $0.20, $0.10 a GB) on a monthly usage invoice, with an
  optional spend cap. Owners and admins get mail at 80% and 100%. Retention is capped by the plan. Checkout, the customer
  portal, and webhooks go through Better Auth's Stripe plugin, with the organization as the customer; the Stripe meter gets
  each organization's extra GB once a day, never twice. `wizelens-cloud stripe-setup` makes the products, prices, meter,
  and webhook in one command; `wizelens-cloud plan set` sets a plan by hand. New options: `--stripe-secret-key`,
  `--stripe-webhook-secret`, `--stripe-prices`.
- **Billing page** (Team, Billing; owners and admins): the plan, this month's GB against the included GB, a month-end
  projection, extra data so far, plan cards (monthly or yearly), Manage billing (Stripe portal), and the spend cap. A banner
  shows at 80% and 100% on Free and when a cap stops ingest. Single sign-on, SCIM, and audit export show the plan they need
  and an upgrade button instead of an error.
- **SCIM provisioning** (cloud, Business and Enterprise; any self-hosted cloud). Make a token under Team, SCIM, and Okta,
  Entra ID, or another identity provider adds people as members and removes them when they are deactivated. Through Better
  Auth's SCIM plugin; every change goes to the audit log.
- **Audit log export** as CSV or JSON (Team, Audit log).
- **Users.** A Users page lists the signed-in users (`enduser.id`) by requests, with failures and latency; each user has a page
  with their requests over time, the errors they hit, and their slowest and newest requests. Error groups, endpoints, and
  insights show how many users they touched. Errors and Logs filter by user, like Requests.
- **Search everywhere.** Requests, Traces, and Logs have the search box with autocomplete: free words filter as before, and
  `status:5xx duration:>1s @user.id:42` narrows the list to what the search finds. The Search page counts each kind and shows
  when the results happened. Ctrl+K also finds error groups, queries, insights, metrics, alerts, SLOs, saved views, and
  dashboards.
- **Saved views and searches.** The star in the top bar saves the page you are on, with its filters and time range. Saved
  views show under Saved in the sidebar; saved searches also show under the Search box. On the cloud they are yours until
  you share them with the team.
- **Dashboards:** your own pages of metric charts. A chart shows one to six metrics, filtered by any attribute value and
  split by any attribute, as lines, areas, stacked bars, numbers, or a table. The Metrics page API takes the same filter.
- **CSV export** on Errors, Logs, Database, Traces, Insights, and Search, next to Requests.
- **Share a page** (cloud): a read-only link to a page as it is now, its numbers kept for 1 to 30 days. Not only traces.
- **SLOs and error budgets.** An SLO says how much of a service's or an endpoint's traffic must succeed, or be fast enough,
  over 7 or 30 days. The SLOs page shows how much error budget is left and how fast it burns over the last hour and 6 hours;
  each SLO has a page with its budget and good share over time. **Alert on burn rate** makes an alert rule that watches it.
- **Apdex** on the Overview and each service page, against a target time per service (500 ms unless you set one on the SLOs
  page).
- **Alerts on the hub,** not only the cloud. Rules can watch one service or one endpoint, and use **at or above** and
  **at or below**. **Remind** while a rule keeps firing, **acknowledge** to stop the reminders, **mute** for an hour, a day, or
  until unmuted, and turn rules **on or off** from the list. Rules send to up to five channels, all editable: Slack,
  **Microsoft Teams**, **Discord**, **PagerDuty**, webhooks, and email (cloud). Each rule has its own page: its value against
  the line over time, every notice and change, and a link to the traces behind it. **Alert on this** opens a new rule from a
  service, an endpoint, an error, or a metric chart.
- **Releases.** Add-ons send the app's version (`release`, or `WIZELENS_RELEASE`; .NET reads the entry assembly's
  version, Node reads `npm_package_version`, React takes a `release` prop, and OpenTelemetry apps send `service.version`).
  Every chart marks the time a new version first sent data. The service page compares its newest versions: requests, error
  rate, p95, and the error groups each one brought. Errors and Insights get a **New in this release** filter.
- **Error tracker workflow.** Resolve an error group, or ignore it for an hour, a day, a week, or for good. A resolved
  group that happens again shows as **Regressed** and comes back to the list. The Errors page lists unresolved groups by
  default, with a Status filter and a **New only** filter. "First seen" is now the first time over all kept data, not the
  start of the range. On the cloud, a group can be **assigned** to a member, and each change writes an audit line.
  Insights get the same: **Mark fixed** and **Dismiss**. The Overview has a "New and Regressed Errors" panel. The hub
  and the cloud keep these states; in-app add-ons show no actions.
- **Hosts and Kubernetes, with no WizeLens agent.** Run the standard OpenTelemetry Collector with the new recipe: the Helm
  chart `deploy/helm/wizelens-collector` (a DaemonSet that reads the kubelet, the node's own host metrics, and your apps'
  OTLP; a Deployment that reads the cluster; RBAC; values for the endpoint, the ingest key, and the cluster name), or
  `deploy/collector/host.yaml` for one machine. It sends to a hub or the cloud. The new **Hosts** page shows CPU, memory,
  the fullest disk, and network per host, with the services on each, and a page per host with charts, file systems,
  services, and pods. The new **Kubernetes** page shows ready nodes, pods, pending pods, restarts in the range, and
  out-of-memory kills, with Pods, Workloads, and Nodes lists, filters for cluster and namespace, and a page per pod
  (containers, restarts, last exits) and per node. A span with `k8s.pod.name` links to its pod and node, and a service's
  page lists its pods and the hosts it runs on. OTLP metrics and spans now keep their resource's host and Kubernetes names;
  resources with no service name are filed as "infrastructure" and stay out of the service list. Same numbers on the hub
  (SQLite) and the cloud (Postgres and ClickHouse). Docs: [Hosts and Kubernetes](https://wizelens.com/docs/kubernetes/).
- **Uptime checks** (hub and cloud). The new **Uptime** page calls your URLs every 1 to 60 minutes: method, headers,
  expected status (`200`, `200-299`, or a list), text the body must contain, and a timeout. It shows each check's status,
  uptime for 24 hours, 7 days, and 30 days, response time over the range, and incidents with their reason. **Run now** tests
  a check at once. Every run is also a request of the `wizelens-uptime` service, so Requests, Errors, Logs, Search, the
  service page, and alert rules see them with nothing new to learn. The hub runs checks from your machine (`--no-uptime`
  turns them off); the cloud runs them as a background job, claimed so replicas never run one twice, and refuses private
  and local addresses unless started with `--allow-private-webhooks`. In the cloud, members and above change checks, every
  change is in the audit log, and header values are stored encrypted with the auth secret.
- **TLS certificate warnings.** https checks show how many days the certificate has left, and the Uptime page warns when
  one ends within 14 days or has ended (also when the certificate is refused). The run adds a warning log line too.
- **Public status pages** (cloud). A project can turn on an unguessable, read-only link that shows check names, their
  state, uptime for 24 hours, 7 days, and 30 days, a bar per day for 30 days, and incident times. Never URLs, headers, or
  errors. A new link stops the old one; turning it on and off is in the audit log and the team notices.
- **Logs outside a request.** Both add-ons now keep lines written at startup, in background jobs, and on timers, with
  their service and level, from every logger they read (.NET `ILogger`, Serilog, NLog; Node `console`, pino, winston,
  bunyan, log4js, consola, NestJS, OpenTelemetry logs). The Logs page shows them as "Outside a request" and can show only
  them, or only lines in requests. New options keep the volume in check: `Logs.Outside` / `logs.outside`,
  `Logs.MinLevel` / `logs.minLevel` (default info), and `Logs.SampleRate` / `logs.sampleRate` (warnings and up are always
  kept), or `WIZELENS_LOGS_OUTSIDE`, `WIZELENS_LOGS_MIN_LEVEL`, and `WIZELENS_LOGS_SAMPLE_RATE`. OTLP log records with no
  trace id are kept the same way on the hub and the cloud.
- **Log patterns.** Lines that differ only in numbers, ids, uuids, and quoted values group into one pattern, with a count,
  a share, the change against the period before, and a trend. Click a pattern to filter the Logs page to it.
- **Log metrics.** Save a log search (hub and cloud share it with the project; an app's own dashboard keeps it in the
  browser) and it becomes a chart of its matching lines over the time range.
- **Log alerts.** An alert rule (hub or cloud) can count the lines of a log search over a window ("Alert on this search" on the
  Logs page fills it in): `Log lines (error and up, "timed out") is 12 (above 10)`.
- **Log retention per project.** Cloud projects can keep logs for more or less time than traces (Team → Projects → Logs
  kept, 1 to 400 days); the hub has `--log-retention` (`WIZELENS_HUB_LOG_RETENTION`).
- **Problems: what is above normal, and why.** A new **Problems** page compares every service and endpoint with the same
  hour in the 4 weeks before (or the days before, on hosts that keep less): error rate, p95, and traffic. Anomalies that
  start together on services that call each other become one problem card, which names a suspected cause: a new release,
  a new error group, a query that got slower (or fails, or runs far more often), or a service further down the calls.
  Plain statistics, no AI. It works in-app, on the hub, and in the cloud, from the same rollups on SQLite, Postgres, and
  ClickHouse.
- **"Is above normal" alerts** (hub and cloud). Pick it as the condition on error rate, p95, or requests, with high, medium, or low
  sensitivity. The notice names the service or endpoint and its normal value. Every fired notice (Slack, email, webhook)
  in the cloud links to the problem it is part of, with the suspected cause, and the Alerts page shows that link too.
- **`list_problems` for AI tools** (hub and cloud): the problems, their suspected causes, and each anomaly against its
  normal. In the cloud, without a project it covers every project you may read.
- **Problems use the release.** The `release` option (above) also reads `OTEL_SERVICE_VERSION` when `WIZELENS_RELEASE` is
  not set, in Node and .NET. Problems uses `service.version` to spot a new release.
- **One stats rebuild for all of the above** (`FACTS_VERSION` 7): errors grouped by their first app frame, log patterns,
  and the versions each service sends. Hosts rebuild their stats once after the upgrade, and the production ClickHouse
  re-settles once. Cloud migrations 17 (uptime), 18 (source maps), 19 (logs), and 20 (problems) run in that order, after 11 to 16.

- **Tags.** Name a search, and everything it finds wears that name as a colored chip in every list: requests, traces,
  spans, logs, errors, endpoints, services, and users. Click a chip, or type `tag:name`, to see them all. WizeLens keeps the tag,
  not a mark on the data, so a tag covers data from before it was made, stays when traces expire, and moves everywhere at
  once when its search changes. **Tag this** on a request, trace, error, service, user, or search fills in a search for the
  endpoint, service, user, or error, and shows what it finds before you save. Three built-in tags come on: `stream`
  (event streams such as MCP, which stay open on purpose), `probe` (health checks), and `bot`. Manage them under
  **Settings → Tags** on the hub and the cloud (members and up; each change is audited), or with the `tags` option in code
  for the in-app dashboard. AI tools get `list_tags`, `tag:` in every search, and the tags of each result. See the Tags
  docs page and docs/TAGS-PLAN.md.
- **A page for each error, endpoint, query, and page route.** An error shows its count over time, its endpoints, the users
  and browsers of its newest occurrences, the stack, and those occurrences. An endpoint shows requests, errors, and
  p50/p95/p99 over time, the queries it runs, what it calls, its errors, and its slowest requests. A query shows its runs
  and time over time, the services and endpoints that run it, and its newest traces. A route shows views and load times
  over time, its components, and its newest page loads. Lists across the app open these pages.
- **A better trace page:** find spans by name or service, errors only, the critical path, expand or collapse all, self time
  on each span, links from a span to its service, endpoint, query, error, and the request's logs, attribute values that
  search, a JSON download, and **Compare** with another trace (numbers, self time per service, and both waterfalls).
- **Dependency map:** each link shows p95 and the share that failed, and opens the service it calls.
- **Number cards link** to the list behind them (for example Error Rate opens the failed requests).

- **Links keep the view.** The time range, a custom window, the compare choice, environment, project, and service are in
  the address bar, so a copied link (or an alert notice) opens exactly what you saw.
- **Custom time range and zoom.** Pick any from–to in the range menu, or drag across a chart to zoom into that span.
- **Compare with last week.** The range menu can compare numbers with the same time last week instead of the period
  before. The Overview activity, Errors over time, and a service's traffic chart draw the compared period as a dashed line.
- **Time zone and clock.** Settings can show times in UTC and on a 24-hour clock.
- **Live or paused** on Logs and Requests: pause to keep the list still while new data comes in.
- **A pricing page at wizelens.com/pricing.** The four cloud plans (Free, Team $29, Business $99, Enterprise), the
  steps for extra data, yearly billing at 12 months for the price of 10, a slider that prices your monthly GB on every
  plan as you move it, what self-hosting costs (nothing), a year-one cost comparison with Datadog and Dynatrace for a
  40-developer company with its sources, and pricing questions. Linked from the top bar, the footer, and the Cloud page.
  The cloud docs have a new "Plans and billing" section: what a GB is, the Free cap's HTTP 429, the spend cap, history
  per plan, and that billing is off when you self-host.
- **Browser source maps.** Minified browser stacks map back to your source: the Errors page, the error page, and the
  trace page's Errors tab show each frame's original file, line, and function, with a few lines of code around the line
  that threw, and the raw stack one click away. Errors
  group by the first frame of your code, so one bug stays one error across builds (the stats rebuild once: facts
  version 7). On your machine it needs no setup: the browser package, the Node add-on, and the hub read the maps your dev
  server serves, and the hub (`--sourcemaps ./dist`) and the Node add-on (`sourceMaps: { dirs }`) read build folders. For
  production, the new `@wizeworks/lens-cli` package uploads maps per release to the hub or the cloud (with a project's
  ingest key): `npx @wizeworks/lens-cli sourcemaps upload ./dist`, or the Vite, webpack, and Next.js plugins at build time.
  The React provider sends the release as `service.version` (the `release` prop, or what the build plugin sets).
- **Install with no code change.** Platform teams can turn WizeLens on without touching a service:
  - **Node:** `NODE_OPTIONS="--import @wizeworks/lens-node/auto"`. It traces every `node:http` server, names Express,
    Fastify, Koa, Hono, and Next.js routes, records their errors, and hooks `pg`, `mysql2`, `better-sqlite3`,
    `node:sqlite`, Prisma Client, gRPC, amqplib, kafkajs, Service Bus, pino, winston, and bunyan as the app loads them.
    Set by variables only: `OTEL_SERVICE_NAME` (else the `package.json` name), `WIZELENS_HUB`, `WIZELENS_ENABLED`, and the
    rest. `WIZELENS_AUTO_SKIP` leaves hooks off.
  - **.NET:** the new `WizeLens.AutoInstrumentation` package is a startup hook
    (`DOTNET_STARTUP_HOOKS=.../WizeLens.AutoInstrumentation.dll`) and hosting startup that does what `AddWizeLens()` and
    `UseWizeLens()` do, and also records EF Core commands and the exceptions an exception page catches. Each release has
    the hook folder as `wizelens-dotnet-auto-<version>.zip`.
  - **Kubernetes:** a mutating webhook (Helm chart `oci://ghcr.io/brandonkorous/charts/wizelens-inject`, image
    `ghcr.io/brandonkorous/wizelens-inject`) adds the hook and the variables to pods labeled
    `wizelens.dev/inject: node` or `dotnet`.
  - The code install stays and wins: when the app calls `createWizeLens()` or `AddWizeLens()` too, the auto install steps
    aside and nothing is counted twice. `UseWizeLens()` now adds its middleware once, however often it is called.
  - New samples with no WizeLens code: `samples/auto-node` and `samples/auto-dotnet`.
- **Java, Python, and Go are first-class.** Start from the OpenTelemetry agents (the Java agent, `opentelemetry-instrument`,
  the Go SDK and contrib) and every insight works on what they send: N+1 queries, N+1 HTTP calls, slow queries, and
  database waits, on old and new semantic-convention names. Thin SDKs add what the agents leave out, with WizeLens
  defaults: the **Java** extension (`com.wizelens:wizelens`, loaded with `-Dotel.javaagent.extensions`) plus a servlet body
  filter; the **Python** package (`pip install wizelens`, found by `opentelemetry-instrument` on its own) with ASGI, Flask,
  and Django body capture; and the **Go** module (`github.com/brandonkorous/wizelens/go`) with `Start`, `Handler`,
  `Transport`, `OpenDB`, and `Logger`. All three keep every trace with an error or a slow span when sampling, the same
  way the add-ons do, put SQL parameters on queries (sensitive names redacted), send logs with their trace, and keep
  request and response bodies with `WIZELENS_CAPTURE_BODY=true`. Runnable samples in `samples/java-spring`,
  `samples/python-fastapi`, and `samples/go-net-http` call each other, so one request crosses three languages. Guides:
  `/docs/java/`, `/docs/python/`, `/docs/go/`.
- **Release workflows for the SDKs.** Tags `python/v*` (PyPI, trusted publishing), `java/v*` (Maven Central, Central
  Portal token and signing key from repository secrets), and `go/v*` (checks the module and warms the Go proxy) publish
  them, each checked against its own version. Setup steps are in `docs/RELEASING.md`.
- **The request body** shows on a request's Headers tab when a service captured it (`wizelens.request.body`).
- **OTLP mapping:** more older names map to the current ones (`db.sql.table`, `net.host.name`, `http.user_agent`,
  `http.flavor`, `messaging.operation`, `code.*`, and others); `http.target` splits into path and query; agents' SQL
  parameters (`db.query.parameter.<key>`, Python's `db.statement.parameters`) become `wizelens.db.parameters`; header
  lists join with `, ` and header names use dashes; an ORM span over a driver span counts as one query.

- **Connect Claude to WizeLens Cloud with a sign-in, not a key.** Add `https://mcp.wizelens.com` to Claude (Settings →
  Connectors), Claude Code, Cursor, or any MCP client. It opens the WizeLens sign-in, and you pick one organization and
  either all its projects (also later ones) or only some. The app gets read-only access that renews on its own, so a
  scheduled task keeps working, until you remove it under **Account → Connected apps**. Admins see and remove everyone's
  apps under **Team → Connected apps**, and leaving the organization ends access at once. The audit log shows who
  connected which app and every call it made. This is OAuth 2.1 with PKCE and dynamic client registration through Better
  Auth's OAuth provider. Read keys stay, for scripts and CI. Self-hosted: it works at `<public-url>/_wizelens/mcp`, and
  `--mcp-url` (`WIZELENS_CLOUD_MCP_URL`) gives MCP its own name behind your proxy.
- **`get_overview`, a health report for agents** (hub and cloud). Requests, error rate, and duration against the window
  before; every service's status, traffic, errors, and p95; the top errors; and the biggest insights. In the cloud, called
  without a project it reports on every project you may read, the ones that need attention first: one call for a morning
  report on 20 APIs.
- **Filter every page by service.** Pick a service in the top bar menu (or any page's Service filter) and every page
  counts that service only: Overview, Requests, Traces, Database, Errors, Logs, Insights, and Metrics. A chip in the top
  bar clears it. Links that name a service still win.
- **Errors:** filter by type, endpoint, critical, and text; order by newest or most frequent; page through every group
  (the list stopped at the newest 200). Error types and services can be clicked to filter.
- **Database:** filter by database, operation, table, and text; order by slowest, most frequent, or total time; page through
  every query. New columns: max, total time, slow, and errors. Endpoints link to their requests; operation bars and table
  rows filter the list.
- **Traces:** filter by status and duration, order by newest or slowest, and page; the timeline shows the first listed trace.
- **Logs:** "this level only", a category filter (click a category), a trace filter, and rows that open to show attributes.
- **Requests:** exact endpoint and user filters (as chips), "with insights", and DB time and errors columns to sort by.
  Links from errors, insights, the Database page, and the service page use the exact endpoint, not a text search.
- **Rendering:** search routes and components; LCP and large images columns.
- **"A new version is ready" notice.** When a host starts a new release, an open dashboard shows a notice with
  Refresh and Later, and keeps working until you refresh. It checks `version.json` every 5 minutes, when the tab comes
  back into view, and when the live-update stream reconnects. A page whose file is gone after a release asks for a
  refresh instead of breaking.
- **Settle in worker threads (cloud, scale mode).** Indexing new traces runs in worker threads, so it uses more than one
  CPU core and ingest and pages stay fast during a backlog. `--settle-workers <n>` (`WIZELENS_CLOUD_SETTLE_WORKERS`);
  default CPUs − 1, at most 4; `0` keeps it in the main thread. A worker that dies fails only its batch, which settles
  again, and a new worker takes its place. The production pod has 2 CPUs and 2 workers.
- **A full page for each service** (`#/services/<name>`). It shows health, requests, error rate, and latency against the
  window before; traffic and latency over time; every endpoint or query; who calls the service and what it calls; and for
  APIs and workers its top errors, slowest requests, newest log lines, runtime metrics, and hosts. The quick look on the
  Services page has a "View full service" button. Search and the Overview's service list open the full page.

### Changed

- **A 4xx answer is not a failure.** A span that answered 400–499 is "not found" or "bad request", not "failed", even when
  the app marks it as an error or records an exception on it. So a page that answers 200 after an internal 404 lookup, and
  a bot asking for files that do not exist, no longer push up error rates, failed requests, error groups, or alerts. 5xx
  answers, and errors on spans with no HTTP status, still count. It follows the OpenTelemetry rule for server spans, and
  applies to client spans as well, because WizeLens sees the other side of the call. Stats are rebuilt once
  (`FACTS_VERSION` 9). Sampling in every SDK (Node, .NET, Go, Java, Python) no longer keeps a trace only for a 4xx.
  The Node framework add-ons (Fastify, Express, Koa, Hono) and `recordException` still record a thrown 4xx error (one
  with a 4xx `statusCode` or `status`) as an exception, but no longer mark the span as failed. .NET does the same for a
  server span that answered 4xx.
- **One store for saved things.** The Logs page's charts are saved searches now (the store of saved views and
  dashboards), so they also show under Saved in the sidebar, on the Search page, and in Ctrl+K, and can be shared or kept
  to yourself on the cloud. Existing charts move over by themselves (cloud migration 22; hub schema 5). The
  `api/saved-searches` routes and the `savedSearches` capability are gone; use `api/saved` with `chart: true`.
- **One version fact.** Problems names a new release from the release facts (`rel`) that the release markers and the
  service page use. The separate `svc.v` facts are gone. Stats are rebuilt once after this update (`FACTS_VERSION` 8).
- Stats are rebuilt once after this update (`FACTS_VERSION` 4), so each count can be read per service and per endpoint.
- **Duplicate queries need known parameters.** A statement with placeholders but no captured parameters is no longer a
  duplicate query (the agents sanitize SQL, so two runs may have had different values). Node and .NET always capture
  parameters, so their results do not change.

### Fixed

- **Source maps under "All projects".** The hub read a stack with the maps of no project when the dashboard showed all
  projects, so maps uploaded to a project did not apply. The errors panel, the error page, and the trace page's Errors tab
  now send the error's trace and span, and the hub and cloud read the maps of the project it was sent to (on the cloud, also
  for a browser error on another project's trace page).
- Danger links (Revoke, Delete) in tables show in red, as meant.
- **A link to an error opens that error.** The Errors page showed the first listed error when the linked one was not
  among the newest 200 (links from the service page do that). It now loads the linked group by key, or says it is not
  in the time range.
- **The trace page uses your app's thresholds** for slow queries and N+1, like the Insights page. It used 100 ms and 5.
- **Cut lists say so.** Errors, Database, Rendering, and Traces titles show "200 of 1,240" when a list holds only part.
  "Top Slow Queries" is now "Slowest Queries".
- **Links keep their place.** Database insight cards open the insight. "View affected requests" shows failed requests.
  The Traces "View all" keeps the search. "View all" on Critical Spans shows only when there are more.
- **Alert notice links open the right project**, and the Alerts page says when a host does not run alerts.
- **An unknown status or duration in a Requests link filters nothing**, the same as an empty one (status matched
  nothing before).

- **No more "Preparing stats" flashing.** Every new trace waits a few seconds for its stats on purpose, so with live
  traffic the banner showed "1 trace left" almost all the time. Now the hub and the cloud count only traces whose stats
  run more than a minute behind (after a restart, a stats rebuild, or a big copy). The banner then says "Stats are
  catching up", and search says "Search is catching up".

## [0.3.0-alpha.3] — Search and scale

One search language everywhere, the cloud on ClickHouse at scale, live updates, traces across projects, and trace times you can trust.

### Fixed

- **A wrong clock no longer makes a request hours long.** Next.js dates its `NextNodeServer.clientComponentLoading` span
  from an old chunk load, so a 44 ms page read as 2,181 s. A span that starts before its parent in the same service now
  starts with its parent. A browser whose clock was 4.6 hours behind (a crawler's renderer) made a page read as 4.6 hours:
  the browser now sends its clock with each batch, and the add-on (Node and .NET) moves the browser's times onto its own
  when they differ by more than 10 s.
- **Health checks are not traced** (Node and .NET). Kubernetes probes, Google and AWS load balancer checks, and Google
  uptime checks were about 200 traces an hour on three small apps and hid every visit. The request runs with tracing off,
  so Next.js and database spans do not start traces of their own either.

- **Old pods no longer pile up in the service list.** The registry has one row per host, so every Kubernetes pod made a
  new row, and the cloud never dropped them. The cloud now drops rows not heard from within the organization's retention
  (the hub already did). The dashboard shows one row per service with "2 of 3 online"; a click shows its hosts, and hosts
  offline for more than a day hide behind "Show old hosts". The top menu counts services, not pods.
- **Admins can forget offline hosts** in the cloud (`POST api/projects/{p}/services/forget`). Each service keeps its newest
  host, traces stay, and the audit log records it.
- **The Ctrl+K backdrop covers the whole page.** It was inside the top bar, whose blur limited it to the top bar's box.
- **Enter in the search box never picks a stale suggestion.** The list for the previous term stayed up while the new one
  loaded, so a quick Enter replaced the word with an unrelated value.
- **Pages no longer time out when counting is slow.** Every page asked for the project's trace and span counts and
  environments; on a busy database those scans filled all 10 Postgres connections. They are now shared for a minute
  (one scan per project at a time), and every query stops after 2 minutes.
- **The cloud starts at once after a facts version change.** It cleared every stat in one Postgres transaction before it
  listened; on a big database that took longer than the startup probe, so the pod restarted forever. The reset now runs
  after start, in batches that commit, and settling waits for it.

### Search

- **One search language everywhere** (docs/SEARCH-PLAN.md): words and `"phrases"`, `field:value` (service, env, trace,
  span, name, method, path, route, status, duration, level, category, kind, user, error, message), `@attribute:value` for
  any span or log attribute, `>`/`>=`/`<`/`<=`, ranges `a..b`, `*` wildcards, `-`/`NOT`, `OR`, and parentheses. Mistakes
  come back with the position of the bad part. Shared test cases in `docs/search-vectors.json`.
- **A Search page** finds requests, traces, spans, and log lines, with autocomplete for fields, attribute keys, and the
  common values of each, and "Show more" paging. Ctrl+K asks the host too, and offers "Search everything".
- **`api/search` and `api/search/suggest`** on the add-on (memory), the hub (SQLite), and the cloud (Postgres), with the
  `search` capability. Results page with a cursor, newest first. The hub and cloud keep `fact_search` and `fact_attrs`
  rows, built when traces settle (facts version 2, so stats rebuild once; cloud migration 8).
- **MCP `search` and `search_fields`**: AI agents search with the same language, on the host's whole store.
- Request searches also match the error messages of the request's spans.
- **Indexed "contains" searches.** The hub keeps SQLite FTS5 trigram indexes over the search text of search rows,
  requests, traces, and log lines, so words of 3 or more characters read an index instead of the whole time window (an
  older hub file fills them once on start). The cloud on Postgres adds `pg_trgm` GIN indexes after it starts, without
  blocking writes; a database without `pg_trgm` keeps scanning, with the same results.
- **MCP `list_traces`, `get_errors`, and `find_slow_queries` read the whole store**, not the newest 500 traces, and take a
  `range` (default 24h), on the add-ons too. `list_traces` also takes `q` in the search language. `find_slow_queries` returns the slowest
  queries, not the newest. The newest traces, which the store indexes once they go quiet, are merged in.

### Live updates

- **Open pages reload as soon as new data is in**, like Supabase's dashboard: the cloud and the hub stream `api/changes`
  (server-sent events, capability `changes`) each time settling builds new stats for a project. The page keeps its numbers
  on screen until the new ones arrive, so nothing flickers. One stream per tab; without it, pages still reload every 15 s.

### Cloud scale mode: telemetry in ClickHouse

- **`--clickhouse <url>`** (`WIZELENS_CLOUD_CLICKHOUSE_URL`) keeps spans, logs, metrics, and every stat and search table in
  ClickHouse 26.8; Postgres keeps accounts and settings, so heavy searches and 30-day pages never slow sign-in or ingest keys.
  Without it, nothing changes (small mode). Pages, searches, autocomplete, metrics, and alerts give the same answers on both:
  the parity tests run the same cases on memory, SQLite, Postgres, and ClickHouse (in CI, ClickHouse runs on the Linux job).
- Everything that touches telemetry goes through one `TelemetryStore`. Retention is a TTL per row; deleting or clearing a project
  removes its rows there too.
- **`wizelens-cloud copy-telemetry`** copies an existing database's telemetry into ClickHouse before switching.
- **Faster on ClickHouse.** Time filters now use the sort key (whole-number literals against Float64 columns kept
  ClickHouse from matching the key). Rollup sums read the raw rows instead of the merged `FINAL` views. Searches fetch only
  the rows of the page instead of joining the project's whole table, and look at the newest day first. The search text has
  a text index instead of an n-gram bloom filter that matched every block. In the load test on 960,000 spans: the
  overview page 2.2 s to 0.3 s, searches 155–732 ms to 42–186 ms (a rare phrase over 30 days still takes about 450 ms).
- **Settling keeps up better**: batches of 2,000 that overlap, written to all tables at once, merged in place, and run back
  to back while a backlog lasts (461 to about 935 traces/s). Its inserts carry deduplication tokens, so one dropped
  connection is retried without counting twice; reads are retried too. A failed batch no longer stops the cloud.
- **Column statistics are off** on ClickHouse: one read failed with `UNKNOWN_CODEC` while loading them under load. The
  hosted ClickHouse gets 4 GiB (was 3).
- **`scripts/load-test.mjs`** sends synthetic traffic to a cloud and times ingest, indexing, searches, and pages against
  the plan's targets. `--ingest-per-minute` (`WIZELENS_CLOUD_INGEST_PER_MINUTE`) raises the per-key ingest limit for it.
- `deploy/docker-compose.cloud.yml` has a `scale` profile with ClickHouse. The hosted cloud gets a ClickHouse StatefulSet with a
  nightly `BACKUP` to Azure Blob (`deploy/README.md`, "ClickHouse").

### Dashboard: Team, Account, and Settings rebuilt

- **Team, Account, and Settings have sections** (a list on the left, tabs on small screens), one at a time, each with its own
  link (`#/team/keys`, `#/account/security`, `#/settings/connect`). They were long stacks of up to 10 panels (Team was 3300 px tall).
- **Forms open from a button** ("Invite someone", "New project", "New key", "Add provider") instead of always showing. Fields,
  drop-downs, and buttons in a form row line up at the top, so a hint under one field no longer pushes the others down
  (Organization, single sign-on, keys). Every drop-down in a form has a visible label.
- **Dialogs in the dashboard's style** replace the browser's confirm and prompt boxes: removing people, cancelling invites,
  revoking keys and links, removing providers, passkeys. Clearing or deleting a project asks you to type its name. Two-step
  sign-in shows buttons first and asks for the password in a dialog.
- **The audit log reads as words**: who (a name or key, not a user id), what ("Made a key"), and the facts, with project and
  key names in place of ids. Roles show as Viewer, Member, Admin, Owner, with what each may do next to the role picker.
- **Read keys pick several projects** in the dashboard (the API already allowed it).
- **Settings fits each mode**: the cloud no longer shows add-on rows it does not have (host, N+1 threshold) or says "SQLite"
  for PGlite (the cloud reports Postgres). A service's sampling shows again. The options table lists every option, including
  `Enabled`, `Dashboard`, and sampling, with its environment variable.
- **Fixed everywhere**: a new page starts at the top (it kept the last page's scroll); number cards no longer squeeze
  "No data for previous day" into a narrow column (the trend line runs along the bottom); page actions such as "New alert" sit
  on the right of the title; the search box no longer cuts its text; flush tables line up with their panel titles; the cloud
  says "Sending to this project", not "Connected to this hub"; Error Rate has the same icon on every page.
- **Requests**: the table has the full width until you pick a request (no empty "Select a request" panel); with the details
  open, Fetch and Insights make room, so the table no longer scrolls sideways at 1440 px. Paths get more room.
- **Metrics**: names wrap at their dots, so the end (`.p50`, `.p99`) always shows; the list is wider, and the runtime tiles
  fill their row.
- Tab bars no longer show a scroll arrow when their tabs fit.

### Traces across projects

- **A trace that crosses projects opens whole in the cloud**: a front end in one project and the shared API it calls in
  another show as one trace. `api/traces/{id}` adds the parts from the other projects the caller may read, in the same
  organization only. A read key gets only its own projects. `join=false` turns it off. Lists, stats, and alerts stay per project.
- MCP `get_trace` and share links join the same way: a read key as far as its projects, a share link as far as its maker
  may read when it is opened (only the shared project once the maker leaves the organization).

### Cloud MCP

- **A read key for several projects connects**: before, the cloud MCP endpoint refused every call without `?project=`, so
  an agent's tool link failed at start. Now `list_projects` names the key's projects, and every tool takes a `project`
  argument (id or name). A key for one project, or `?project=`, works as before.
- The cloud loads a project's recent traces only when a tool reads them, not on every MCP request.
- Tests connect a real MCP client (initialize, tools/list, a call) to the cloud (also on ClickHouse), the hub, and the
  Node and .NET add-ons.

### Cloud mail

- `--mail-reply-to` (`WIZELENS_CLOUD_MAIL_REPLY_TO`) sets where replies go, for a sender address with no inbox (Resend and SMTP).
- The hosted cloud sends from `hello@updates.wizelens.com`, with replies to `hello@wizelens.com`.
- The sender name is "WizeLens Hello".
- Emails show their status: the mark's center dot and a stripe across the top of the card use the email's tone
  (blue for notices, green when good, amber for warnings, red for problems). The dot after "WizeLens" is gone.
- The site build makes the four mail marks and a BIMI logo (`/brand/bimi.svg`, SVG Tiny PS) for inbox sender pictures.

## [0.3.0-alpha.2] — Send-only in production

Ready for production: the add-ons send to the cloud and serve nothing anyone can read, and cloud sign-in moves to Better Auth.

### Send-only in production

- **The add-ons are send-only outside development** (.NET: outside the Development environment; Node and Next.js: when
  `NODE_ENV=production`). They still capture and send to the hub or cloud and take browser spans, but serve no dashboard,
  read API, or MCP: every other path under `/_wizelens` is a 404, so nobody can read traces from a production app.
  Traces stay in memory, and the hub gets no address to read from. Turn the dashboard on anyway with `Dashboard` /
  `dashboard` or `WIZELENS_DASHBOARD=true`.
- **`WIZELENS_ENABLED`** turns an add-on on or off with no code change (the option still wins).
- **Browser:** `<WizeLensProvider hud={false}>` (recorder option `readServer: false`) sends spans but never reads traces back.
- .NET: `Storage` is now nullable; unset means SQLite with the dashboard and memory without it.

### Cloud notices and digests

- **Security notices**, always on: password changed (also after a reset), email changed (sent to the old address), two-step
  sign-in on or off, passkey added or removed, new backup codes, and a sign-in on a new browser and system.
- **Team change emails** for owners and admins, from the audit log, grouped per batch and leaving out the reader's own changes.
  A member hears when their own role changes; every member hears when the organization is deleted.
- **Project health emails**: a busy project went quiet for 2 hours, and when its data is back.
- **Digests**: daily, weekly, and monthly per project, at each person's hour and time zone, with requests, error rate, average
  and p95 time, SQL queries, alerts fired, top errors, slowest endpoints, and insights. Weekly is on by default.
- **Emails panel** on the Account page, `GET`/`PATCH api/me/notifications`, and one-click stop links (`List-Unsubscribe`,
  RFC 8058) on team, health, and digest emails.
- Email templates gain stat tiles and lists. Migration 7 adds `mail_prefs`, `digest_prefs`, `digest_sends`, `known_devices`,
  `project_health`, and `audit.noticed` (older audit lines count as noticed, so an upgrade sends nothing for the past).

### Cloud email: Resend, templates, and a suppression list

- **Resend:** `--resend-api-key` (`WIZELENS_CLOUD_RESEND_API_KEY`) sends every email through the Resend API, in place of SMTP
  (never both). Each email has an idempotency key and is tried up to 4 times on 429 and 5xx answers, using `Retry-After`.
- **Bounces and complaints:** a Resend webhook to `/_wizelens/api/mail/resend` with `--resend-webhook-secret`
  (`WIZELENS_CLOUD_RESEND_WEBHOOK_SECRET`). The Svix signature is checked (5-minute window). After a hard bounce no mail goes to the
  address; after a spam complaint only mail the person asked for goes there. Confirming the address by link clears it.
  Migration 6 adds `mail_suppressions`.
- **Email templates:** every email is content only (heading, text, facts, one button, footer) in `mail/emails.ts`, drawn by one
  React Email layout (`mail/layout.tsx`) and one brand theme (`mail/theme.ts`), with a plain-text version from the same content.
  Alert emails show the project, value, threshold, and time, with a red dot when they fire and green when they resolve.
  `pnpm --filter @wizeworks/lens-cloud email:preview <folder>` writes every email to HTML and text.
- The start log says which mail service is on (`Mail  Resend`), and warns when Resend runs without the webhook secret.

### Cloud accounts on Better Auth

- **Sign-in is now [Better Auth](https://better-auth.com)** (pinned to 1.7.10), in place of the hand-written accounts. It runs at
  `/_wizelens/api/auth/*` and also handles organizations, members, roles, and invites.
- **New for people:** password reset and email confirm by link; change email (confirmed by the old address first) and change
  password (optionally signing out other devices); two-step sign-in with an authenticator app and 10 backup codes; passkeys;
  a list of signed-in devices with sign-out per device; delete your account (refused while you are the last owner of a team);
  delete an organization (owners, with the password). A new **Account** page in the dashboard.
- **Single sign-on per organization** with Better Auth's SSO plugin: owners and admins connect OIDC (Okta, Entra ID, Google,
  Auth0, Keycloak) or SAML 2.0 on the Team page. Sign-in works once the email domain is proven with a DNS TXT record; new people
  from that domain join as members, with a confirmed email. The sign-in page shows "Sign in with SSO" once a provider is ready.
  OIDC needs the provider's origin in `--sso-origins` (`WIZELENS_CLOUD_SSO_ORIGINS`), so the cloud fetches from no other place.
  Migration 5 adds `sso_providers`.
- **Email:** `--smtp-url` and `--mail-from` send confirm, reset, invite, delete, and alert emails. Alert rules can email members of
  the organization. Without SMTP, emails are written to the log.
- **Safer by default:** the first account needs a one-time setup link the cloud prints at start, so nobody else can claim a fresh
  cloud. Sign-in tries are limited per client address on every instance (`--trust-proxy` behind your own proxy). Passwords are
  12 to 128 characters, and breached passwords are refused with Postgres (`--[no-]check-pwned-passwords`). Sessions are checked in
  the database on every request, so a sign-out or a removed member takes effect at once. Invite ids are never listed to members.
  A database trigger keeps one owner in every organization.
- **Upgrade:** set `--auth-secret` (`WIZELENS_CLOUD_AUTH_SECRET`, 32+ random characters; required with Postgres). Migration 4 keeps
  people, organizations, members, projects, and keys; old passwords still work and are rehashed at the next sign-in. Everyone signs
  in once more. Open invites get new links: copy them again from the Team page.
- **API changes:** `api/auth/state` is now `api/me`. `api/auth/setup`, `signup`, `login`, `logout`, `invites/*`, `api/orgs/{org}/invites`,
  and `api/orgs/{org}/members/*` are gone: use Better Auth's routes. New: `GET api/invites/{id}`, `DELETE api/orgs/{org}`.
- `scripts/cloud-smoke.mjs` takes the setup token, and waits for stats to settle (it failed on a fresh cloud since the stats change).

## [0.3.0-alpha.1] — Phase 3: the cloud

The hosted service for many teams, and fixes found by running WizeLens in a large multi-pane React app with a Fastify API and Prisma.

### Next.js, page loads that join the server, and sampling

- **Next.js:** `registerWizeLens()` from `@wizeworks/lens-node/next` in `instrumentation.ts`. Each request is one trace named by
  its route, with Next.js's own render, route handler, and fetch steps inside it; the dashboard is served on the Next.js port with
  no route file; `onRequestError` records server errors once, with a log line.
- **The page load joins the server's trace.** Responses carry `Server-Timing: wl-trace;desc=…, wl-endpoint;desc="…"`; the page
  load uses that trace id, and browser spans go to the server that holds their trace (same origin only). The HUD reads each
  request from the server that answered it.
- **Sampling** for the Node and .NET add-ons: `sampling: { rate }` / `Sampling.Rate` / `WIZELENS_SAMPLE_RATE`. The choice comes
  from the trace id, so every service keeps the same traces; traces with an error or a slow server-side span are kept at any
  rate. The Settings page shows it.
- Fixed: database spans that name only the operation and table (Better Auth) now count as database calls.
- Fixed: federation and hub sends are no longer recorded as app traffic under Next.js.
- Fixed: the browser no longer records its own calls to another service's `/_wizelens` API.
- Fixed: alert notices say what happened (`above 5`, `no longer above 5`, `alerts when above 5`), and `PATCH` on an alert rule
  changes only the fields it sends.

### Stats from the database, with no read limits

- **Hub and cloud pages are computed in the database.** A background job sums each finished trace into totals per 10 seconds,
  5 minutes, and 1 hour (`rollup_*`, `hist_*`), plus small row tables for the lists (`fact_*`). Pages read those, so the cloud's
  20,000-trace read limit (`maxStatsTraces`) and the 200,000-point metric limit (`maxMetricPoints`) are gone, with no sampling banner.
  A late span sums its trace again; pruned traces come out of the totals.
- **The hub serves pages too** (`api/models/{page}`, capability `serverStats`), so its range goes to 7 days instead of 24 hours.
- **One code path:** every page is a `PageDef` in `@wizeworks/lens-core` (`PAGES`) that lists what it needs. The cloud and hub answer
  in SQL; in-app dashboards answer the same needs in the browser.
- **Metrics** are summed per series at ingest into the same three tiers; the Metrics page and metric alerts read them.
- Counts, sums, and averages are exact. p50, p95, and p99 come from a histogram and are within 2%.
- After an upgrade, pages say "Preparing stats" while older traces are summed (hub: about 100 to 200 traces per second).
  An upgraded cloud fills metric totals from new points only.
- Measured: 30,000 traces over 7 days on the hub and 42,000 on Postgres at 200 traces per second; every page answered in under 60 ms.
- Changes you can see: service-to-service edges list the busiest first; a selected queue or worker on Services shows real traffic
  (it showed zeros); 24-hour, 7-day, and 30-day ranges start on a 5-minute or 1-hour edge, so they can be up to an hour longer.

### Metrics

- A new **Metrics** page: CPU, memory, heap, event loop, garbage collection, request times, and your own counters, per service.
  Counters show as a rate per second, histograms as p50, p95, and p99. Lines can be split by service or by any attribute.
- **Node:** runtime metrics every 10 seconds with no code, and `wizelensMetricExporter(wizelens)` for OpenTelemetry metrics.
- **.NET:** every `Meter` with no code: the .NET runtime, ASP.NET Core, `HttpClient`, and your own meters.
- **Hub and cloud:** OTLP metrics at `/v1/metrics` (JSON or protobuf) from any language. The cloud adds metric alert rules.
- Add-ons keep one hour (`api/metrics/points`) and send metrics to the hub or cloud with the traces.
- MCP tools `list_metrics` and `get_metric`.

### Logs from the loggers apps already use

- **Node:** `console.*` calls during a request now go into its trace, with no code change (`captureConsole: false` turns it off).
  Fastify apps get `request.log` and `app.log` lines through `wizelensFastify`. New: `instrumentPino`, `instrumentWinston`,
  `instrumentBunyan`, `instrumentConsola`, `log4jsAppender`, `nestLogger` (NestJS), and `wizelensLogProcessor` (OpenTelemetry logs).
  Before, only `wizelens.logger` lines were kept, so a Fastify app showed no logs.
- **.NET:** `WizeLens.Serilog` (`.WriteTo.WizeLens()`) and `WizeLens.NLog` (the `WizeLens` target). `UseSerilog()` replaces the
  `ILogger` providers, so Serilog apps showed no logs before.
- **Browser:** `@wizeworks/lens-react` copies `console.*` calls into the page view's trace (`captureConsole`). `api/client-spans`
  takes a `logs` list next to `spans`.

### Cloud (`@wizeworks/lens-cloud`)

- `wizelens-cloud` on Postgres (`DATABASE_URL`), or PGlite in-process for trials. Docker image `ghcr.io/brandonkorous/wizelens-cloud`
  and `deploy/docker-compose.cloud.yml` with Postgres.
- **Accounts and teams:** first-run setup, email and password sign-in, organizations with owner, admin, member, and viewer roles,
  invite links, and a Team page (members, projects, keys, shared links, organization settings, audit log).
- **Projects and keys:** ingest keys (`wl_ik_`) tie each sender to one project; add-ons use them as `WIZELENS_HUB_TOKEN`, OTLP apps
  as a bearer header. Read keys (`wl_rk_`) give AI agents and scripts read-only access to the projects you pick.
- **Server-side stats:** the server computes every page, so the time range goes to 7 and 30 days. Very busy ranges say when the numbers
  come from the newest part of the data.
- **Alerts:** rules on error rate, p95 and average latency, requests, new error types, and slow queries; checked every minute; notices
  to webhooks and Slack when a rule fires and when it resolves. The Alerts page and the bell show them.
- **Sharing:** read-only links to one trace, 1 to 30 days, with view counts, revocable.
- **AI access:** the MCP endpoint takes read keys only, and every tool call goes into the organization's audit log.
- **History:** retention per organization (default 30 days, up to 400); clear or delete a project's data.

### Dashboard

- Every page is now one model function in `@wizeworks/lens-core` (`PAGE_MODELS`). The browser runs it for in-app and hub; the cloud
  runs it on the server. Filters, sort, and paging live in the URL, so a view can be shared.
- Charts show dates on ranges of more than two days.

### Fixed

- **Database time in the HUD and dashboard was too high** when queries ran at the same time. It added them up, so a request could
  show more database time than server time. Database and outbound time are now wall time; "All queries added up" is shown beside it.
- **Span times were rounded to the millisecond** (OpenTelemetry anchors each span on `Date.now()`). Node spans now keep sub-ms
  start and end times, so fast queries keep their order on the timeline.
- **CORS preflights were traced** and filled half the request list in cross-origin apps. They are skipped now (Node and .NET).
- **`SET LOCAL`, `BEGIN`, and `COMMIT` were flagged as duplicate and N+1 queries.** Session statements are skipped by those rules (JS and .NET).
- **One slow first request became many "slow query" insights.** Slow queries that run together are now one "Database wait" insight,
  timed as wall time. A slow `SET` or `BEGIN` is a database wait too, not a slow query.
- **"Server render is 158% of render time"**: the share mixed page loads with in-app route changes. It now compares the same page loads.
- **Component hotspots blamed wrappers** (error boundaries, providers, framework internals) for their children's time.
  Components rank by their own render time now, and components with under 1 ms of own time raise nothing.
- **Image timing stopped after about 250 resources**, because it read the browser's resource buffer. It uses an observer now.
- **A failed request flashed past in the HUD** when background requests kept coming. Failures stay on the card for 8 seconds.
- **Counts did not match**: the Errors badge now equals Total Exceptions, and Insights Found is the same on the Overview and
  Insights pages. The Requests page shows "Requests With Insights".
- **A request the client left was saved as "200, 0 bytes"**, and the queries its handler ran afterwards counted as server time.
  Node now marks it `wizelens.request.aborted` with no status, the dashboard shows "Aborted", and server time only counts work inside the span.
- **A CORS layer could remove `X-WizeLens-Trace` from `Access-Control-Expose-Headers`.** The Node add-on merges the names back in.
- `<WizeLensProvider capturePages={false}>` was in the docs but did nothing. The prop now works.
- **The HUD broke hydration in server-rendered apps** (Next.js) when its panel was open, it was minimized, or requests were kept
  from the last page. It read those during the first render, which the server cannot do. The first render now matches the server; saved settings apply right after.
- **First paint was counted after the tab came back.** A page that loaded in a background tab showed a first paint of minutes, so
  "Client render" read 20 s. First paint now follows the largest-paint rule: paints after the tab was first hidden are skipped.
- **A page load was saved twice** when the provider mounted again on the same page (a hot reload in development). Only the first
  tracker on a page sends its full-load view.
- **The Web App error rate on the Errors page was far too high** (18% against 2.5% on Services). It counted browser fetches that
  failed but not the ones that reached the server. A request now counts for every service it touched.
- The Pages & Routes table says which columns come from full page loads only, so SSR time can be above render time without looking wrong.

## [0.2.0-alpha.1] — Phase 2: the local hub

One place for the traces of every service. Each add-on still keeps its own store and dashboard.

### Hub (`@wizeworks/lens-hub`)

- `npx @wizeworks/lens-hub` or `docker run -p 5960:5960 -v wizelens:/data ghcr.io/brandonkorous/wizelens-hub`.
- The full dashboard (`mode: "hub"`), the read API, a health check, and the read-only MCP endpoint (`--mcp`) over every service.
- One SQLite file (`~/.wizelens/hub/hub.db`): the newest 50,000 traces or 7 days (`--max-traces`, `--retention`).
- OTLP/HTTP intake at `/v1/traces` and `/v1/logs`: JSON or protobuf, gzip, older attribute names mapped. Any OpenTelemetry app can send.
- A service registry: online, idle, or offline; project, environment, host, runtime, and how it sends.
- Projects and environments: `WIZELENS_PROJECT` (OTLP: `service.namespace`) groups services. The top bar filters by both.
- Still federates to services that do not send to it. Hides remotes it already has, so nothing is read twice.
- Local only by default. `--host 0.0.0.0 --token <text>` for a team network (bearer header, or a one-time browser link that sets a cookie).
- `--import <file>` copies an add-on's `.wizelens/traces.db` into the hub.

### Add-ons

- .NET (`HubUrl`, `HubToken`, `Project`) and Node (`hub`, `hubToken`, `project`), or `WIZELENS_HUB`, `WIZELENS_HUB_TOKEN`, `WIZELENS_PROJECT`:
  send every span, log, and remote to the hub each second, with a heartbeat, a bounded queue, back-off, and one warning when the hub is down.
  Calls to the hub are never traced.
- `api/info` reports `project` and `hub`. The in-app Settings page links to the hub.
- Node: browser spans with the `messaging` category are kept (they were turned into `browser`).

### HUD

- Minimize to the WizeLens icon. The choice survives a refresh.

### Project

- The hub image is built and checked in CI. A version tag pushes it to GHCR.

## [0.1.0-alpha.1] — Phase 1: the in-app add-on

The first release. WizeLens runs inside each app, keeps its own traces, and serves the dashboard at `/_wizelens`.

### Capture

- **ASP.NET Core** (`WizeLens.AspNetCore`): requests, routing and handler time, outgoing `HttpClient` calls, `ILogger` logs, exceptions,
  request and response headers, client address, user, request id, body sizes, tags (`WizeLensRequest.Tag`), optional response bodies.
- **Databases (.NET):** EF Core (`WizeLens.EntityFrameworkCore`), any ADO.NET provider and Dapper through `ProfiledDbConnection`,
  and automatic capture of Npgsql, MySqlConnector, and Microsoft.Data.SqlClient.
- **gRPC and messaging (.NET):** Grpc.AspNetCore and Grpc.Net.Client, RabbitMQ.Client, Azure Service Bus, MassTransit, and Kafka through `WizeLens.Kafka`.
- **Node** (`@wizeworks/lens-node`): Express, Fastify, Koa, and Hono; outgoing `fetch`; routing time; logs; exceptions; the same request details and tags as .NET.
- **Databases (Node):** `pg`, `mysql2`, `better-sqlite3`, `node:sqlite`, Prisma, TypeORM, and Drizzle, one line each, plus `traceDb()` for any other driver.
- **gRPC and messaging (Node):** `@grpc/grpc-js`, `amqplib` (RabbitMQ), `kafkajs`, and `@azure/service-bus`. Trace context travels in message headers, so one trace follows a message across services.
  Pull-style receives (`channel.get`, `receiveMessages`) are recorded as receive spans. gRPC servers tell callers where their dashboard lives, so gRPC calls federate like HTTP.
- **Browser** (`@wizeworks/lens-react`): fetch spans linked to server traces, render time, page views with TTFB / SSR / FCP / LCP / INP / CLS,
  hydration, slow and oversized images, React component render stats, and browser errors.

### Dashboard

- Overview, Requests, Traces, Database, Rendering, Errors, Logs, Services, Insights, and Settings, plus a full trace page
  (timeline, SQL, HTTP, messages, logs, errors).
- Every number compares itself with the previous period. Search everything with Ctrl K. Light and dark themes. Works on phones and tablets.
- Reads every connected service and merges their traces in the browser, with clock-skew correction across services.
- Knows where it runs (`mode` and `capabilities` in `api/info`), ready for the local hub and the cloud.

### In-page HUD

- A corner card with Total, Server, Database, and Render time, health colors from the brand guide, hover cards, a small details panel,
  and links that open the full dashboard in a new tab.

### Analysis

- N+1 queries, N+1 HTTP calls, duplicate queries, slow queries, errors, render bottlenecks, and component hotspots, with the same rules in .NET and JS.

### AI access

- An opt-in, read-only, redacted MCP endpoint with five tools: `list_traces`, `get_trace`, `find_slow_queries`, `find_n_plus_one`, `get_errors`.

### Storage

- Traces survive restarts in a small SQLite file per app (newest 2,000 traces or 24 hours). Falls back to memory, and never breaks the app.

### Known limits

- Hono has no separate routing moment, so Hono requests have no routing time.
- Azure Service Bus on .NET links a processed message to its sender instead of making it a child, so the consumer starts its own trace.
- Npgsql and MySqlConnector do not report returned rows.
- Message sends and database calls are recorded inside a request (or a message handler) only. Startup and background work is skipped
  unless you turn on `traceQueriesOutsideRequests` (Node).

### Project

- CI on Linux and Windows: size rules, builds, all tests, and a trial pack. A release workflow publishes to npm and NuGet from a version tag.
- Code rules checked on every build: 250 lines per file, 50 lines per function, one-line comments.
