# Speed plan: every page under a second

Written 2026-12-21, after production pages took 2 to 6 seconds.

## What we measured

From the cloud's own traces and ClickHouse's `system.query_log` (24 hours, 2026-12-21):

- Page models were slow on the server: `models/overview` p95 4.8 s, `models/problems` 4.3 s, `models/traces` 3.5 s. Almost all of it was ClickHouse time (`dbMs` ≈ request time).
- The page queries were not slow by themselves. The worst overview query took 0.24 s alone. In production it took 5–6 s: 0.5 s on a CPU and **4 s waiting for one** (`OSCPUWaitMicroseconds`).
- ClickHouse was busy with writes. The writer user used 85% of query CPU (41,900 of 49,000 CPU-seconds a day), and ClickHouse made about 100,000 new parts an hour, so merges ran all the time.
  - Every metric batch (about 4 a second) read the series state from the `metric_series` FINAL view: 207,000 rows a read, 22,900 CPU-seconds a day.
  - Every metric batch then read the stored histograms of its buckets three times, and wrote 7 inserts, each a new part of about 50 rows.
- One page sends up to 21 queries at once, each with up to 4 threads. On a 4-core node already busy with writes, one page asked for about 10 CPU-seconds.
- Some reads did much more work than their answer needs:
  - Metric totals joined the whole `metric_series` table (1.6 million series, from Kubernetes job pods). The "Ingest queue" alert read 1.8 million rows and 700 MiB every 30 seconds. With the join side filtered it reads 52,000 rows: 51 ms of CPU instead of 1,783.
  - Whole traces were read with `FINAL`, which turns off skip indexes and PREWHERE: 6.2 million rows a load. Without `FINAL` the same load reads 163,000 rows.
  - The best example of a group (`top`) was read from FINAL views with every row's example: 900,000 rows and 260–330 MiB a query.

## The rule

A read costs what it returns, not what is stored. A write costs what it adds, not one part per batch. See the 2026-10-24 note: nothing should take a second at this scale.

**Who does the work.** The database does the heavy work, the server a little, the browser as little as possible:

1. The database filters, joins, adds up, ranks, spreads buckets, and pages. It sends one row for each thing on the page, not one for each series, bucket, or histogram bin.
2. The server names, labels, and shapes those rows, and does math on them only when their number is small and bounded.
3. The browser draws. It gets finished numbers, not rows to add up.

A big answer also hurts other pages: while the server parses 250 MB, every other request waits (a 2 ms `services` read took 1.7 s in production).

## Phases

One commit per phase, one PR at the end.

1. **Metric reads join only the series they found.** The series side of every metric totals join is filtered to the scope, the names, and the found keys.
2. **Whole traces without FINAL.** Raw spans and logs are read with PREWHERE on the trace id and the newest version of each span or log is kept in code.
3. **Group examples in two steps.** ClickHouse first finds each key's best bucket from the plain columns, then reads the example (`top`, `ids`) only for those buckets.
4. **The metric writer keeps series state in memory.** The last value of each series stays in memory for 10 minutes (200,000 series at most); ClickHouse is read only on a miss, without FINAL. Histograms are still read from ClickHouse, so a clear on another pod cannot bring old counts back. Later: one insert per table for many batches.
5. **One answer per page at a time.** The model route shares a request in flight, so ten people on one page start one set of queries. Reader queries carry the page name in `log_comment` (`wizelens:<page>`).
6. **Loading that does not jump.** Pages show skeletons shaped like their content (after 0.15 s, so a fast answer never flashes). A page opened again shows its last numbers at once. Old numbers stay on screen with a thin bar under the top bar while new ones load. The dashboard keeps its own `wl-` styles; it does not use Silica UI.
7. **Measure in production** and write the numbers here. Done: see "Results in production".

## Results in production (2026-12-21, PR #186)

Measured in `system.query_log` in the first minutes after the deploy at 21:03 UTC.

| What | Before | After |
| --- | --- | --- |
| ClickHouse CPU, all users | 36.7 s per minute | 17.9 s per minute |
| Writer CPU (same 5 minutes, one day apart) | 159.7 s | 75.3 s |
| Reader CPU (same 5 minutes) | 22 s for 40 queries | 4.2 s for 278 queries |
| Reader p95 | 840 ms | 104 ms |
| Metric alert query | 1,091 ms, 1,986 ms CPU, 1.8M rows | 119 ms, 66 ms CPU, 74k rows |
| `metric_series FINAL` state reads | 351k a day | 0 |
| Overview page queries (`wizelens:overview`) | seconds | p50 12 ms, p95 327 ms |

Every reader query now is under 1 s. Watch slow pages with:
`SELECT log_comment, quantile(0.95)(query_duration_ms) FROM system.query_log WHERE user = 'wizelens_reader' AND event_time > now() - INTERVAL 1 HOUR GROUP BY log_comment`.

## The database does the math (2026-12-21)

Production, after PR #186: `models/metrics` still had a p95 of 8.3 s and `models/problems` 4.1 s. Both read many small rows and added them up in Node.

Measured on one ClickHouse (2 CPUs, 4 GB), 63,000 metric series, and 14 rollup kinds over 36 days; every page gave the same answer before and after:

| Page | Before | After | Sent by the database |
| --- | --- | --- | --- |
| Metrics, 24 h | 5.4-5.9 s | 0.9 s | 250 MB to 1.8 MB |
| Metrics, 7 days | 3.6 s | 2.2-2.5 s | |
| Problems, 1 h | 1.2 s | 0.7 s | 40 MB to 9 MB |
| Problems, 24 h | 3.2 s | 1.2 s | 109 MB to 11 MB |
| Problems, 7 days | 5.1 s | 1.4 s | 237 MB to 16 MB |

Other pages were already near 0.1-0.4 s on this data and stayed there, with 1-5 calls in place of 1-7.

What each read does now, on ClickHouse:

| Read | State |
| --- | --- |
| Metrics page | Groups series in the database (`metrics/sql-groups.ts`); only a chosen metric reads its series |
| Metric totals, first and last values, split buckets, histograms (metric detail, infra, alerts) | From raw parts, no `FINAL`; buckets are shared out in the database (`metrics/sql-ch.ts`) |
| Page groups and series (all `models/*` pages, their alerts) | One packed row per key; totals, examples, ids, and histograms start together, as one statement (`scale/sql/rollup-ch.ts`) |
| `api/traces` with `since` | One read in place of four |
| Whole traces | The newest version of each row is picked by the database |
| `api/services` | Its reads run side by side |
| Bell and logo dot (`models/bell`) | The database picks the newest 15; before, the browser loaded 300 whole traces (1.8 MB) every 5 seconds and worked them out |
| Lists, list totals, search, suggestions, slowest endpoints | Already filtered, added up, and paged by the database |

Postgres and SQLite hosts group metrics in the database too (`metrics/sql-groups-rows.ts`); only histograms are still added up in code there.

Left as it is: insights are ranked and paged in Node. They are about 400 rows that the database already added up, and the search reads titles that Node writes.

## Smaller blocks and shorter queries (2026-12-23, PRs #206 to #208)

ClickHouse time of one read, from `system.query_log` in production. "Before" is 3 hours with 4 to 105 reads a page. "After" is the first minutes after each deploy with 2 to 10 reads a page (Overview 44 after #207), so take it as rough.

| Read, p50 | Before | After smaller blocks (#206) | After shorter queries (#207, #208) |
| --- | --- | --- | --- |
| Bell | 1,738 ms, 10.5M rows | 1,697 ms, 2.2M rows | 396 ms, 0.5M rows |
| Overview | 1,209 ms, 5.9M rows | 760 ms, 0.7M rows | 236 ms, 0.6M rows |
| Problems | 1,221 ms, 7.4M rows | 664 ms, 1.7M rows | 477 ms, 1.5M rows |
| Database | 804 ms, 6.6M rows | 523 ms, 0.9M rows | 318 ms, 0.5M rows |

The slowest read left is the Problems page over 7 days: 1.8 s and 677 MiB for the p95 of every endpoint in five windows.

What we learned:

- **Rows read are not the whole cost.** After #206 the bell read a fifth of the rows and took as long as before. Most of its time was planning a query of 100,000 characters. Look at `QueryPlanOptimizeMicroseconds`, `QueryAnalysisMicroseconds`, and `QueryPlanBuildMicroseconds` in `ProfileEvents`.
- **ClickHouse plans every copy of a subquery.** Write a condition once around a `UNION ALL`, not once in each branch; ClickHouse moves it into the branches. A test keeps reads short (`scale/sql/rollup-ch.test.ts`).
- **Read windows of one series together**, with the window as a column (`scale/sql/series-ch.ts`).
- **The index block size of a table cannot be changed in place.** `telemetry/ch/grain.ts` swaps each table for a new one and moves its parts; hourly totals of 11 days were the same before and after.
- **Test with long texts and many keys.** Two releases broke pages that passed every test: Problems ran the server out of memory with 7,300 endpoints, and Database failed on SQL texts of 70,000 characters.

## Decisions for Brandon

- ClickHouse asks Kubernetes for 0.2 CPU (`deploy/k8s/base/clickhouse.yaml`). Under load it gets a small share of the node. Raising it to 1 CPU fits on the node today, but restarts ClickHouse once.
