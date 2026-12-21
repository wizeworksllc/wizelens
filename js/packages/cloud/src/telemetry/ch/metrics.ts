// Metric rollups on ClickHouse: the same series state and tier rows as Postgres, merged by the tables instead of upserts.
import { createHash } from "node:crypto";
import {
  groupMetricSeries, type MergedHistogram, mergeStoredHists, metricBatchWrites, metricHistOfColumns, type MetricPoint, METRIC_SERIES_COLUMNS, type MetricState,
  METRIC_TIER_COLUMNS, metricSeriesValues, metricStateOfColumns, type MetricTierWrite, metricTierValues, seriesKeyOf, TIERS,
} from "@wizeworks/lens-core/internal";
import type { WriteOptions } from "../store.js";
import type { ChClient } from "./http.js";
import { markSeen, seenBefore } from "./seen.js";
import { readSeriesStates, SeriesStates } from "./series-states.js";
import { nextVer, rowOf } from "./util.js";

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");
const cols = (list: readonly string[]) => list.map((c) => (c === "project" ? "project_id" : c));

const TIER_INPUT = [
  "project_id String, org_id String, env String, series_key String, name String, bucket_ms Float64, cnt Float64, vsum Float64, vmin Nullable(Float64)",
  "vmax Nullable(Float64), first_ms Float64, first_v Nullable(Float64), last_ms Float64, last_v Nullable(Float64), rate_delta Float64, rate_ms Float64",
  "h_count Float64, h_sum Float64, h_min Nullable(Float64), h_max Nullable(Float64), h_bounds Nullable(String), h_counts Nullable(String), ver UInt64, expire_ms Float64",
].join(", ");

/** Sums add, extremes keep extremes, first and last follow time, and histogram counts follow the newest write that had some. `org_id` is the table's last column. */
const tierInsert = (table: string) => `${table}_t SELECT project_id, env, series_key, name, bucket_ms, sum(cnt), sum(vsum), min(vmin), max(vmax),
  min(first_ms), argMinState(first_v, first_ms), max(last_ms), argMaxState(last_v, last_ms), sum(rate_delta), sum(rate_ms), sum(h_count), sum(h_sum),
  min(h_min), max(h_max), argMaxState(h_bounds, ver), argMaxState(h_counts, ver), max(expire_ms), any(org_id) FROM input('${TIER_INPUT}')
  GROUP BY project_id, env, series_key, name, bucket_ms`;

/** One project and its organization. */
type Owner = { id: string; org: string };

/** Stored histograms of the buckets this batch adds counts to. */
async function storedHists(ch: ChClient, project: string, env: string, tiers: readonly MetricTierWrite[]) {
  const stored = new Map<string, MergedHistogram | null>();
  for (const tier of TIERS) {
    const mine = tiers.filter((t) => t.tier === tier && t.row.hist);
    if (!mine.length) continue;
    // Every sort-key column, with IN, so the index skips to the buckets. With has() and no name it read the whole table.
    const sql = `SELECT series_key, bucket_ms, h_count, h_sum, h_min, h_max, h_bounds, h_counts FROM metric_${tier.name}
      WHERE project_id = {p1:String} AND name IN {p2:Array(String)} AND bucket_ms IN {p3:Array(Float64)} AND env = {p4:String} AND series_key IN {p5:Array(String)} AND h_count > 0`;
    const uniq = <T>(f: (t: MetricTierWrite) => T) => [...new Set(mine.map(f))];
    const rows = await ch.query(sql, [project, uniq((t) => t.name), uniq((t) => t.bucket), env, uniq((t) => t.key)]);
    for (const r of rows) stored.set(`${tier.name} ${r.series_key} ${Number(r.bucket_ms)}`, metricHistOfColumns(r));
  }
  return (t: MetricTierWrite) => stored.get(`${t.tier.name} ${t.key} ${t.bucket}`) ?? null;
}

/** Each series' state: kept ones from memory, the rest from ClickHouse. */
async function statesOf(ch: ChClient, kept: SeriesStates, project: string, env: string, keys: readonly string[], now: number) {
  const out = new Map<string, MetricState | null>();
  const missing = keys.filter((k) => {
    const s = kept.get(project, env, k, now);
    if (s !== undefined) out.set(k, s);
    return s === undefined;
  });
  if (missing.length) for (const r of await readSeriesStates(ch, project, env, missing)) out.set(String(r.series_key), metricStateOfColumns(r));
  return out;
}

async function writeOnce(ch: ChClient, kept: SeriesStates, owner: Owner, env: string, points: readonly MetricPoint[], now: number, retentionMs: number): Promise<void> {
  const project = owner.id;
  const groups = groupMetricSeries(points, (p) => sha1(seriesKeyOf(p)));
  const { series, tiers } = metricBatchWrites(groups, await statesOf(ch, kept, project, env, [...groups.keys()], now), now);
  mergeStoredHists(tiers, await storedHists(ch, project, env, tiers));
  const ver = nextVer(now);
  const tierCols = cols(METRIC_TIER_COLUMNS);
  for (const tier of TIERS) {
    const rows = tiers.filter((t) => t.tier === tier).map((t) => ({ ...rowOf(tierCols, metricTierValues("ch", project, env, t)), org_id: owner.org, ver, expire_ms: t.bucket + retentionMs }));
    await ch.insert(tierInsert(`metric_${tier.name}`), rows);
  }
  const seriesRows = series.map((s) => ({ ...rowOf(cols(METRIC_SERIES_COLUMNS), metricSeriesValues("ch", project, env, s)), org_id: owner.org, ver, expire_ms: s.state.lastMs + retentionMs }));
  await ch.insert("metric_series_t", seriesRows);
  // Kept only once written: a failed write is tried again from the stored states.
  for (const s of series) kept.set(project, env, s.key, s.state, now);
}

/** Points by service: a series key holds its service, so two services never share a series. */
function byService(points: readonly MetricPoint[]): Map<string, MetricPoint[]> {
  const out = new Map<string, MetricPoint[]>();
  for (const p of points) {
    const list = out.get(p.service);
    if (list) list.push(p);
    else out.set(p.service, [p]);
  }
  return out;
}

const laneOf = (env: string, service: string) => `${env}\u0000${service}`;

/** Metric writes one at a time per project, environment, and service (each reads the series state it advances); lanes run side by side. */
export class MetricWriter {
  private readonly lanes = new Map<string, Promise<void>>();
  /** When each busy lane's unfinished writes were queued, oldest first. */
  private readonly queued = new Map<string, number[]>();

  /** The states this writer wrote. One writer per partition means no other process advances them. */
  readonly #kept = new SeriesStates();

  constructor(private readonly ch: ChClient) {}

  /** Forget a project's kept states, after its data was cleared here. */
  forget(projectId: string): void {
    this.#kept.dropProject(projectId);
  }

  write(project: Owner, env: string, points: readonly MetricPoint[], now: number, retentionMs: number, o: WriteOptions = {}): Promise<void> {
    if (!points.length) return Promise.resolve();
    const runs = [...byService(points)].map(([service, mine]) => {
      const lane = laneOf(env, service);
      return this.#inLane(`${project.id}\u0000${lane}`, now, () => this.#once(project, env, lane, mine, now, retentionMs, o));
    });
    return Promise.all(runs).then(() => undefined);
  }

  /** How long the oldest unfinished write of these lanes has waited, in ms; 0 when they are idle. */
  waitMs(projectId: string, env: string, services: readonly string[], now: number): number {
    let oldest = now;
    for (const s of services) oldest = Math.min(oldest, this.queued.get(`${projectId}\u0000${laneOf(env, s)}`)?.[0] ?? now);
    return now - oldest;
  }

  /** How many lanes have a write waiting or running. */
  get busyLanes(): number {
    return this.lanes.size;
  }

  async #once(project: Owner, env: string, lane: string, points: readonly MetricPoint[], now: number, retentionMs: number, o: WriteOptions): Promise<void> {
    // The sender hung up, so it sends this batch again: this copy is not counted.
    if (o.signal?.aborted) return;
    if (o.batchId && (await seenBefore(this.ch, project.id, o.batchId, lane))) return;
    await writeOnce(this.ch, this.#kept, project, env, points, now, retentionMs);
    if (o.batchId) await markSeen(this.ch, project.id, o.batchId, lane, now);
  }

  #inLane(key: string, at: number, work: () => Promise<void>): Promise<void> {
    const times = this.queued.get(key) ?? [];
    times.push(at);
    this.queued.set(key, times);
    const run = (this.lanes.get(key) ?? Promise.resolve()).then(work).finally(() => {
      times.shift();
      if (!times.length && this.queued.get(key) === times) this.queued.delete(key);
    });
    const tail = run.catch(() => undefined);
    this.lanes.set(key, tail);
    // The last write of a lane removes it, so the map holds only busy lanes.
    void tail.then(() => this.lanes.get(key) === tail && this.lanes.delete(key));
    return run;
  }
}
