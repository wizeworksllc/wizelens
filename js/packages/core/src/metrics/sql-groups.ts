// The metrics page: the database turns every series into one row per metric, service, and page bucket, and sends only those. The SQL here is ClickHouse's; sql-groups-rows.ts has the others'.
import { planSeries, planTotals, type Segment, type Tier } from "../scale/window.js";
import type { TimeWindow } from "../stats/common.js";
import { emptyGroupBuckets, METRIC_BUCKETS, METRIC_SPARK_BUCKETS, type MetricGroupBuckets, type MetricGroupData, placeMetricBucket } from "./from-rollups.js";
import { metricHistOfColumns } from "./ingest.js";
import { scaleMetricRow } from "./rollup.js";
import { displayOf, mergeHistogram } from "./series.js";
import { MetricArgs, type MetricDialect, metricOwnerWhere, type MetricSql, type MetricSqlScope, metricTable } from "./sql-args.js";
import { chMetricSeries, chSpread } from "./sql-ch.js";
import { rowGroupBucketsSql, rowGroupHistsSql, rowGroupTotalsSql } from "./sql-groups-rows.js";
import type { MetricRows, MetricSteps } from "./sql-read.js";

type Plan = { tier: Tier; mode: "sql" | "split" };
type Which = "spark" | "line";
export interface Want {
  which: Which;
  n: number;
  plan: Plan;
}

const SERIES = "project_id, env, series_key";
const GROUP = "s.name, s.service, s.kind, s.monotonic";
const N = { spark: METRIC_SPARK_BUCKETS, line: METRIC_BUCKETS };

/** The scope's series seen since `since`, one row each: the newest version, without FINAL. A dead series, such as a finished job pod, stays out. */
function seriesSql(a: MetricArgs, s: MetricSqlScope, since: number): string {
  const where = [...metricOwnerWhere(a, s), ...(s.env === undefined ? [] : [`env = ${a.p(s.env)}`]), ...(s.names ? [a.in("name", s.names)] : [])];
  if (s.service !== undefined) where.push(`service = ${a.p(s.service)}`);
  where.push(`last_ms >= ${a.p(since)}`);
  return chMetricSeries("name, service, kind, monotonic, unit, description", where.join(" AND "));
}

const joined = (inner: string, series: string) => `(${inner}) t JOIN (${series}) s ON s.project_id = t.project_id AND s.env = t.env AND s.series_key = t.series_key`;

/** Conditions on a tier table for the scope and some bucket starts. The service comes from the series side of the join. */
function tierWhere(a: MetricArgs, s: MetricSqlScope, from: string, to: string): string {
  return [...metricOwnerWhere(a, s), ...(s.env === undefined ? [] : [`env = ${a.p(s.env)}`]), ...(s.names ? [a.in("name", s.names)] : []), from, to].join(" AND ");
}

/** Per metric, service, and kind over the window: series, points, and newest values. Read from raw rollup rows, which add up without FINAL. */
export function metricGroupTotalsSql(scope: MetricSqlScope, segments: readonly Segment[]): MetricSql {
  const a = new MetricArgs("ch");
  const branch = (g: Segment) => {
    const where = tierWhere(a, scope, `bucket_ms >= ${a.p(g.from)}`, `bucket_ms < ${a.p(g.to)}`);
    return `SELECT ${SERIES}, sum(cnt) * ${Number(g.weight)} AS n, max(last_ms) AS l, argMaxMerge(last_v) AS v FROM ${metricTable(g.tier)}_t WHERE ${where} GROUP BY ${SERIES}`;
  };
  const inner = `SELECT ${SERIES}, sum(n) AS n, max(l) AS last_at, argMax(v, l) AS last_v FROM (${segments.map(branch).join(" UNION ALL ")}) GROUP BY ${SERIES} HAVING sum(n) > 0`;
  const series = seriesSql(a, scope, Math.min(...segments.map((g) => g.from)));
  const cols = "argMax(s.unit, t.last_at) AS unit, argMax(s.description, t.last_at) AS description, count() AS series, sum(t.n) AS points, max(t.last_at) AS last_ms, sum(ifNull(t.last_v, 0)) AS last_sum";
  return { sql: `SELECT ${GROUP}, ${cols} FROM ${joined(inner, series)} GROUP BY ${GROUP} ORDER BY ${GROUP}`, args: a.list };
}

/** Each tier bucket's page buckets: the one holding its middle, or every one it overlaps with its share. */
function placedSql(a: MetricArgs, scope: MetricSqlScope, w: TimeWindow, { n, plan }: Want): string {
  const ms = plan.tier.ms;
  const size = (w.to - w.from) / n;
  const split = plan.mode === "split";
  const pad = split ? ms : ms / 2;
  const range = [`bucket_ms ${split ? ">" : ">="} ${a.p(w.from - pad)}`, `bucket_ms < ${a.p(split ? w.to : w.to - pad)}`] as const;
  const sums = ["cnt", "vsum", "rate_delta", "rate_ms"];
  const perBucket = `SELECT ${SERIES}, bucket_ms, ${sums.map((c) => `sum(${c}) AS ${c}`).join(", ")} FROM ${metricTable(plan.tier)}_t WHERE ${tierWhere(a, scope, ...range)} GROUP BY ${SERIES}, bucket_ms`;
  if (!split) return perBucket.replace("bucket_ms, sum(cnt)", `least(${n - 1}, floor((bucket_ms + ${ms / 2} - toFloat64(${w.from})) / ${size})) AS b, sum(cnt)`).replace(/bucket_ms$/, "b");
  const spread = chSpread(perBucket, sums.join(", "), w, n, ms);
  return `SELECT ${SERIES}, b, ${sums.map((c) => `sum(${c} * share) AS ${c}`).join(", ")} FROM (${spread}) WHERE share > 0 GROUP BY ${SERIES}, b`;
}

/** Per group and page bucket: the series' values added up (a gauge's mean, a counter's rate), and how many series had one. */
export function metricGroupBucketsSql(scope: MetricSqlScope, w: TimeWindow, want: Want): MetricSql {
  const a = new MetricArgs("ch");
  const inner = placedSql(a, scope, w, want);
  const series = seriesSql(a, scope, w.from - want.plan.tier.ms);
  const value = "if(s.kind = 'sum' AND s.monotonic, if(t.rate_ms > 0, t.rate_delta / t.rate_ms * 1000, NULL), if(t.cnt > 0, t.vsum / t.cnt, NULL))";
  return { sql: `SELECT ${GROUP}, t.b AS b, sum(${value} AS v) AS sum_v, count(v) AS count_v FROM ${joined(inner, series)} GROUP BY ${GROUP}, b HAVING count_v > 0`, args: a.list };
}

/** Per group and tier bucket: histograms with the same bounds added up. Code spreads them over page buckets. */
export function metricGroupHistsSql(scope: MetricSqlScope, w: TimeWindow, tier: Tier): MetricSql {
  const a = new MetricArgs("ch");
  const where = tierWhere(a, scope, `bucket_ms > ${a.p(w.from - tier.ms)}`, `bucket_ms < ${a.p(w.to)}`);
  const inner = `SELECT ${SERIES}, bucket_ms, sum(h_count) AS n, sum(h_sum) AS total, min(h_min) AS lo, max(h_max) AS hi, ifNull(argMaxMerge(h_bounds), '[]') AS bounds,
    JSONExtract(ifNull(argMaxMerge(h_counts), '[]'), 'Array(Float64)') AS counts FROM ${metricTable(tier)}_t WHERE ${where} GROUP BY ${SERIES}, bucket_ms HAVING n > 0`;
  const cols = "sum(t.n) AS h_count, sum(t.total) AS h_sum, min(t.lo) AS h_min, max(t.hi) AS h_max, t.bounds AS h_bounds, toJSONString(sumForEach(t.counts)) AS h_counts";
  const by = `${GROUP}, t.bucket_ms, t.bounds, length(t.counts)`;
  return { sql: `SELECT ${GROUP}, t.bucket_ms AS bucket_ms, ${cols} FROM ${joined(inner, seriesSql(a, scope, w.from - tier.ms))} GROUP BY ${by}`, args: a.list };
}

const isTrue = (v: unknown) => v === true || Number(v) === 1;
const groupId = (r: Record<string, unknown>) => JSON.stringify([r.name, r.service, r.kind, isTrue(r.monotonic)]);

function groupOf(r: Record<string, unknown>): MetricGroupData {
  return {
    name: String(r.name), service: String(r.service), kind: r.kind as MetricGroupData["kind"], monotonic: isTrue(r.monotonic), unit: String(r.unit), description: String(r.description),
    series: Number(r.series), points: Number(r.points), lastMs: Number(r.last_ms), lastSum: Number(r.last_sum), spark: emptyGroupBuckets(N.spark), line: emptyGroupBuckets(N.line),
  };
}

function fillValues(byId: ReadonlyMap<string, MetricGroupData>, rows: MetricRows, which: Which): void {
  for (const r of rows) {
    const into = byId.get(groupId(r))?.[which];
    if (!into) continue;
    into.sum[Number(r.b)] = Number(r.sum_v);
    into.count[Number(r.b)] = Number(r.count_v);
  }
}

function fillHists(byId: ReadonlyMap<string, MetricGroupData>, rows: MetricRows, w: TimeWindow, wants: readonly Want[]): void {
  const row = { cnt: 0, vsum: 0, vmin: null, vmax: null, firstMs: 0, firstV: null, lastMs: 0, lastV: null, rateDelta: 0, rateMs: 0 };
  const add = (into: MetricGroupBuckets, i: number, share: number, r: Record<string, unknown>) => {
    const h = scaleMetricRow({ ...row, hist: metricHistOfColumns(r) }, share).hist;
    if (h) into.hists[i] = mergeHistogram(into.hists[i] ?? null, h);
  };
  for (const r of rows) {
    const g = byId.get(groupId(r));
    for (const x of g ? wants : []) for (const p of placeMetricBucket(Number(r.bucket_ms), w, x.n, x.plan)) add(g![x.which], p.index, p.share, r);
  }
}

/** The metrics by name search, plus those `keep` names (the runtime strip and the chosen metric). */
export interface MetricGroupPick {
  service?: string;
  keep(name: string): boolean;
}

/** The three grouped reads in a database's own SQL. */
function groupSqlOf(d: MetricDialect) {
  if (d === "ch") return { totals: metricGroupTotalsSql, buckets: metricGroupBucketsSql, hists: metricGroupHistsSql };
  return {
    totals: (s: MetricSqlScope, segments: readonly Segment[]) => rowGroupTotalsSql(d, s, segments),
    buckets: (s: MetricSqlScope, w: TimeWindow, want: Want) => rowGroupBucketsSql(d, s, w, want),
    hists: (s: MetricSqlScope, w: TimeWindow, tier: Tier) => rowGroupHistsSql(d, s, w, tier),
  };
}

/** Every metric in the window, grouped, and the services that sent any. `pick` narrows what gets charts, not the services. */
export function* metricGroupSteps(d: MetricDialect, scope: MetricSqlScope, w: TimeWindow, now: number, pick: MetricGroupPick): MetricSteps<{ groups: MetricGroupData[]; services: string[] }> {
  const segments = planTotals(w, now, Number.POSITIVE_INFINITY);
  const sql = groupSqlOf(d);
  if (!segments.length) return { groups: [], services: [] };
  const [totals] = yield [sql.totals(scope, segments)];
  const all = totals!.map(groupOf);
  const groups = pick.service ? all.filter((g) => g.service === pick.service) : all;
  const names = (display: string) => [...new Set(groups.filter((g) => pick.keep(g.name) && displayOf(g) === display).map((g) => g.name))];
  const [values, rates, hists] = [names("value"), names("rate"), names("percentiles")];
  const byId = new Map(groups.map((g) => [groupId(g as unknown as Record<string, unknown>), g]));
  const want = (which: Which): Want => ({ which, n: N[which], plan: planSeries(w, N[which], now, Number.POSITIVE_INFINITY) });
  const [spark, line] = [want("spark"), want("line")];
  const mine = { ...scope, service: pick.service };
  const jobs: { q: MetricSql; fill: (rows: MetricRows) => void }[] = [];
  const valued = [...values, ...rates];
  if (valued.length) jobs.push({ q: sql.buckets({ ...mine, names: valued }, w, spark), fill: (rows) => fillValues(byId, rows, "spark") });
  // A gauge's newest value is its last point, so only counters need the finer line.
  if (rates.length) jobs.push({ q: sql.buckets({ ...mine, names: rates }, w, line), fill: (rows) => fillValues(byId, rows, "line") });
  for (const tier of hists.length ? new Set([spark.plan.tier, line.plan.tier]) : []) {
    const wants = [spark, line].filter((x) => x.plan.tier === tier);
    jobs.push({ q: sql.hists({ ...mine, names: hists }, w, tier), fill: (rows) => fillHists(byId, rows, w, wants) });
  }
  const rows = jobs.length ? yield jobs.map((j) => j.q) : [];
  jobs.forEach((j, i) => j.fill(rows[i]!));
  return { groups, services: [...new Set(all.map((g) => g.service))].sort() };
}

/** Two step lists side by side: their queries go together, step by step. */
export function* bothMetricSteps<A, B>(a: MetricSteps<A>, b: MetricSteps<B>): MetricSteps<[A, B]> {
  let [x, y] = [a.next([]), b.next([])];
  while (!x.done || !y.done) {
    const mine = x.done ? [] : x.value;
    const rows = yield [...mine, ...(y.done ? [] : y.value)];
    if (!x.done) x = a.next(rows.slice(0, mine.length));
    if (!y.done) y = b.next(rows.slice(mine.length));
  }
  return [x.value, y.value];
}
