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

## Phases

One commit per phase, one PR at the end.

1. **Metric reads join only the series they found.** The series side of every metric totals join is filtered to the scope, the names, and the found keys.
2. **Whole traces without FINAL.** Raw spans and logs are read with PREWHERE on the trace id and the newest version of each span or log is kept in code.
3. **Group examples in two steps.** ClickHouse first finds each key's best bucket from the plain columns, then reads the example (`top`, `ids`) only for those buckets.
4. **The metric writer keeps series state in memory.** The last value of each series stays in memory for 10 minutes (200,000 series at most); ClickHouse is read only on a miss, without FINAL. Histograms are still read from ClickHouse, so a clear on another pod cannot bring old counts back. Later: one insert per table for many batches.
5. **One answer per page at a time.** The model route shares a request in flight, so ten people on one page start one set of queries. Reader queries carry the page name in `log_comment` (`wizelens:<page>`).
6. **Loading that does not jump.** Pages show skeletons shaped like their content (after 0.15 s, so a fast answer never flashes). A page opened again shows its last numbers at once. Old numbers stay on screen with a thin bar under the top bar while new ones load. The dashboard keeps its own `wl-` styles; it does not use Silica UI.
7. **Measure in production** and write the numbers here.

## Decisions for Brandon

- ClickHouse asks Kubernetes for 0.2 CPU (`deploy/k8s/base/clickhouse.yaml`). Under load it gets a small share of the node. Raising it to 1 CPU fits on the node today, but restarts ClickHouse once.
