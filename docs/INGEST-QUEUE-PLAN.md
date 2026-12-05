# WizeLens — Ingest Queue Plan

Drafted 2026-12-04, after the incident below. Rule: **an ingest call answers after the batch is safe, never after it is
written.** Slow writes may make data late. They must never make a sender time out, resend, or stop.

## What happened on 2026-12-04

- Every metric write, for every project, ran in one line inside the one cloud process (`MetricWriter`). From 10:00
  UTC the line needed ~3,850 s of ClickHouse work per hour. It never drained.
- `POST api/ingest` waits for every write before its 204. Batches waited past the add-on's 5 s timeout. The add-on
  kept the batch and sent it again, so the line grew faster.
- The process ran out of heap about every 3 hours (exit 139). A restart is `Recreate`, so ingest was down while it
  came back, and every sender queued more.
- Six services stopped sending for up to 15 hours. sparx `api-rest` needed a restart to empty its queue. The daily
  review noticed it; no alert did.
- #154 split the line per project, environment, and service. That buys headroom. It does not change the shape: a
  sender still waits on writes it should not see.

Likely side effect to check: a batch that timed out on the sender was often still written by the cloud, then sent
again. Spans and logs are kept once (ReplacingMergeTree). Metric rollups ADD, so today's metric counts and sums may be
inflated for the affected services.

## Today's path (what changes)

| Step | Now | After |
|---|---|---|
| Auth, rate limit, plan limit | before the body is read | same |
| Read and parse the body | in the request | same (the queue holds parsed, redacted batches) |
| Postgres registry, ClickHouse raw rows, metric rollups | awaited before 204 | a worker, after the 202 |
| Settle queue `touch` | in-memory, same process | the worker that wrote the rows |
| Answer | 204 after the writes; 400 for an OTLP write error | 202 after the queue has it; 503 + Retry-After when full |

Entry points that move: add-on `api/ingest`, OTLP `/v1/traces|logs|metrics`, browser `client-spans`. Source maps and
packages stay synchronous: they are rare and small.

## Design

1. **One interface, `IngestQueue`**: `put(batch)`, `take(lane)`, `ack`, `retry(after)`, `dead(reason)`, `depth()`.
   Two drivers:
   - `memory`: bounded, in-process. For PGlite/Postgres small mode, self-hosted installs, and tests. Same API, same
     back-pressure answers, no durability across a restart (as today).
   - `jetstream`: NATS JetStream in the `wizelens` namespace. Chosen by `WIZELENS_CLOUD_QUEUE_URL`. See "Where the
     queue runs" below.
2. **A batch is a message.** It carries the key's project and org, the sender, the parsed and redacted signals, the
   byte count, and a **batch id**. New add-ons send `Idempotency-Key`; for older ones the id is a hash of the body.
3. **Lanes stay the ordering rule.** A message is split by service before it is queued, onto subject
   `ingest.<partition>` where partition = hash(project, env, service) mod N. One consumer per partition keeps each
   series read-modify-write in order. N starts at 8.
4. **The worker writes once per batch id.** Before metric rollups it records the id (ClickHouse `ingest_seen`, TTL 2
   days). A redelivered or resent batch is acked without writing. That fixes the double counting above.
5. **Back-pressure is an answer, not a timeout.**
   - Queue past its byte limit, or the org past its fair share: `503` (`429` for the org case) with `Retry-After`.
   - The add-on already backs off on non-2xx. It keeps the batch and tells the dashboard why.
   - Usage (bytes, spans, points) is counted at accept. Today it is counted after the writes.
6. **Failures are visible.**
   - A write error retries with backoff (5 tries). After that the batch goes to `ingest.dead` with the reason.
   - Queue depth, oldest message age, accept latency and per-lane wait become cloud metrics.
   - An alert fires when a service that sent in the last day has sent nothing for 15 minutes.

## Where the queue runs (decided 2026-12-04)

WizeLens gets its own NATS, in the `wizelens` namespace. It does not share sparx's.

- What exists: `sparx-prod` already runs `statefulset/nats` (`nats:2.10-alpine`, JetStream on, file store, 6 GB cap
  on an 8 Gi disk, 512 Mi limit). On 2026-12-04 it used 3m CPU and 33 Mi. It is sparx's event bus.
- Why not share it: WizeLens watches sparx. A sparx NATS restart, a full disk, or a bad sparx deploy would stop
  WizeLens ingest at the moment it is needed most. Ingest volume could also fill the disk sparx's events need.
- What we run: a copy of `sparx.works/k8s/self-hosted/nats.yaml` (StatefulSet, ConfigMap, Service, PVC on
  `managed-csi`, `/healthz` probes on 8222), renamed into `wizelens`. Same image and settings; cost is about 50 Mi of
  memory and one small disk.
- Size: start with a 10 Gi disk and `max_file_store: 8GB`. The `ingest` stream gets its own byte cap under that; when
  it is full, ingest answers 503 + Retry-After (design item 5), never drops.
- Access: client auth on, and a NetworkPolicy so only `cloud` pods reach 4222. No public Service.
- File: `deploy/k8s/base/nats.yaml`, listed in `deploy/k8s/base/kustomization.yaml` next to `clickhouse.yaml`. The
  auth secret is made in `.github/workflows/deploy.yml` like `clickhouse-env`. Ships with phase 3's JetStream step,
  not before.

## Phases

| Phase | What | Ships alone? |
|---|---|---|
| 0 (done) | #154 lanes; restart the stuck senders | yes |
| 1. Guardrails | Load shedding (503 + Retry-After when lane wait passes 2 s); stop work for a request the client already dropped; batch id and `ingest_seen`; the "stopped sending" alert | yes |
| 2. Add-on | Byte cap per batch (1 MB), gzip, smaller batch after a timeout, `Idempotency-Key`; Node first, then .NET, Python, Java, Go | yes, one SDK at a time |
| 3. Queue | `IngestQueue`, memory driver, ingest answers 202 (memory driver done: `cloud/src/queue/`; `consume(handler)` hides take/ack/retry/dead; OTLP still answers 200, as its spec asks); then the JetStream driver behind `WIZELENS_CLOUD_QUEUE_URL` (done: `queue/jetstream.ts`; subjects `ingest.p.<n>`, dead-letter stream `INGEST_DEAD`; `deploy/k8s/base/nats.yaml`; password secret `nats-auth` made by the deploy) | yes, memory first |
| 4. Roles | `WIZELENS_CLOUD_ROLE=web|worker|all`. Web: 2+ replicas, RollingUpdate, so a deploy no longer stops ingest. Worker: settle, jobs, consumers. Rate limiters move to the queue or Postgres. (Roles done: `cloud/src/roles.ts`, `pods.ts`; `rate_counts` table; changes over NATS `ingest.changes`; migrations take an advisory lock; `deploy/k8s/base/cloud.yaml` has `cloud` ×2 and `cloud-worker`.) The cloud traces itself (moved from phase 1 on 2026-12-04; done: `cloud/src/self-trace.ts`, on with `WIZELENS-CLOUD-SELF-TOKEN`): the worker sends to the web role, and ingest routes are not traced, so it never traces its own intake in a loop. | after 3 |

## Not in scope

- The self-hosted hub (`lens-hub`) keeps its SQLite write path. It serves one team on one machine.
- Changing how settle works. It already runs off the request; phase 4 only moves it to the worker role.

## Decisions (all made 2026-12-04)

1. ~~Queue tool~~ **Decided 2026-12-04: NATS JetStream, WizeLens's own server** (see "Where the queue runs").
   Postgres would put MBs/s of JSON through the shared Azure server that every product uses. ClickHouse has no ack,
   so redelivery and ordering would be hand-built.
2. **Decided 2026-12-04: self-hosted cloud installs default to the memory driver.** NATS is opt-in by setting
   `WIZELENS_CLOUD_QUEUE_URL`. A small install gets 202 + back-pressure without running another server.
3. **Decided 2026-12-04: phases 1 and 2 first, then the queue.** They would have kept today's incident small, and
   each ships alone.
