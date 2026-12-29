// The metrics page on Postgres and SQLite: the same grouped reads as sql-groups.ts. Values go in the text in reading order, as SQLite's "?" needs.
import type { Segment, Tier } from "../scale/window.js";
import type { TimeWindow } from "../stats/common.js";
import { MetricArgs, metricOwnerWhere, metricProjectColumn, type MetricSql, type MetricSqlScope, metricTable } from "./sql-args.js";
import type { Want } from "./sql-groups.js";

type RowDialect = "pg" | "sqlite";

const GROUP = "s.name, s.service, s.kind, s.monotonic";
const seriesId = (d: RowDialect) => `${metricProjectColumn(d)}, env, series_key`;

/** Conditions on the scope, then more in their order. */
function scoped(a: MetricArgs, s: MetricSqlScope, more: () => string[]): string {
  const where = [...metricOwnerWhere(a, s), ...(s.env === undefined ? [] : [`env = ${a.p(s.env)}`]), ...(s.names ? [a.in("name", s.names)] : [])];
  return [...where, ...more()].join(" AND ");
}

/** `inner` (rows per series) with each series' name, service, and kind. A dead series, such as a finished job pod, stays out. */
function joined(a: MetricArgs, d: RowDialect, inner: string, s: MetricSqlScope, since: number): string {
  const where = scoped(a, s, () => [...(s.service === undefined ? [] : [`service = ${a.p(s.service)}`]), `(last_ms >= ${a.p(since)} OR last_ms < 0)`]);
  const on = seriesId(d).split(", ").map((c) => `s.${c} = t.${c}`).join(" AND ");
  return `(${inner}) t JOIN (SELECT ${seriesId(d)}, name, service, kind, monotonic, unit, description FROM metric_series WHERE ${where}) s ON ${on}`;
}

/** The value of `col` in the row with the newest `at`. SQLite takes a bare column from the row its one max() picks; the query must have that max(). */
const newest = (d: RowDialect, col: string, at: string) => (d === "sqlite" ? col : `(array_agg(${col} ORDER BY ${at} DESC))[1]`);

/** Per metric, service, and kind over the window: series, points, and newest values. */
export function rowGroupTotalsSql(d: RowDialect, scope: MetricSqlScope, segments: readonly Segment[]): MetricSql {
  const a = new MetricArgs(d);
  const id = seriesId(d);
  const branch = (g: Segment) =>
    `SELECT ${id}, cnt * ${Number(g.weight)} AS n, last_ms, last_v FROM ${metricTable(g.tier)} WHERE ${scoped(a, scope, () => [`bucket_ms >= ${a.p(g.from)}`, `bucket_ms < ${a.p(g.to)}`])}`;
  const inner = `SELECT ${id}, SUM(n) AS n, MAX(last_ms) AS last_at, ${newest(d, "last_v", "last_ms")} AS last_v FROM (${segments.map(branch).join(" UNION ALL ")}) u GROUP BY ${id} HAVING SUM(n) > 0`;
  const from = joined(a, d, inner, scope, Math.min(...segments.map((g) => g.from)));
  const cols = `${newest(d, "s.unit", "t.last_at")} AS unit, ${newest(d, "s.description", "t.last_at")} AS description, COUNT(*) AS series, SUM(t.n) AS points, MAX(t.last_at) AS last_ms, SUM(COALESCE(t.last_v, 0)) AS last_sum`;
  return { sql: `SELECT ${GROUP}, ${cols} FROM ${from} GROUP BY ${GROUP} ORDER BY ${GROUP}`, args: a.list };
}

/** Tier rows with their page bucket `b` and share of it: the bucket holding the middle, or each one overlapped. */
function placedSql(a: MetricArgs, d: RowDialect, scope: MetricSqlScope, w: TimeWindow, { n, plan }: Want): string {
  const ms = plan.tier.ms;
  const size = (w.to - w.from) / n;
  const split = plan.mode === "split";
  const pad = split ? ms : ms / 2;
  const [least, most] = d === "sqlite" ? ["MIN", "MAX"] : ["LEAST", "GREATEST"];
  const whole = (x: string) => (d === "sqlite" ? `CAST(${x} AS INTEGER)` : `FLOOR(${x})`);
  const rows = (b: string) =>
    `SELECT ${seriesId(d)}, bucket_ms, cnt, vsum, rate_delta, rate_ms, ${b} AS b FROM ${metricTable(plan.tier)} WHERE ${scoped(a, scope, () => [`bucket_ms ${split ? ">" : ">="} ${a.p(w.from - pad)}`, `bucket_ms < ${a.p(split ? w.to : w.to - pad)}`])}`;
  if (!split) return `SELECT r.*, 1 AS share FROM (${rows(`${least}(${n - 1}, ${whole(`(bucket_ms + ${ms / 2} - ${w.from}) / ${size}`)})`)}) r`;
  // A tier bucket touches at most this many page buckets, counted from its first one.
  const steps = Array.from({ length: Math.min(n, Math.ceil(ms / size) + 1) }, (_, i) => `SELECT ${i} AS step`).join(" UNION ALL ");
  const first = whole(`(${most}(bucket_ms, ${w.from}) - ${w.from}) / ${size}`);
  const lo = `${most}(bucket_ms, ${w.from} + (b + step) * ${size})`;
  const hi = `${least}(bucket_ms + ${ms}, ${w.from} + (b + step + 1) * ${size}, ${w.to})`;
  return `SELECT ${seriesId(d)}, cnt, vsum, rate_delta, rate_ms, b + step AS b, (${hi} - ${lo}) / ${ms} AS share FROM (${rows(first)}) r CROSS JOIN (${steps}) p`;
}

/** Per group and page bucket: the series' values added up (a gauge's mean, a counter's rate), and how many series had one. */
export function rowGroupBucketsSql(d: RowDialect, scope: MetricSqlScope, w: TimeWindow, want: Want): MetricSql {
  const a = new MetricArgs(d);
  const id = seriesId(d);
  const sums = ["cnt", "vsum", "rate_delta", "rate_ms"].map((c) => `SUM(${c} * share) AS ${c}`).join(", ");
  const inner = `SELECT ${id}, b, ${sums} FROM (${placedSql(a, d, scope, w, want)}) x WHERE share > 0 GROUP BY ${id}, b`;
  const value = "CASE WHEN s.kind = 'sum' AND s.monotonic THEN CASE WHEN t.rate_ms > 0 THEN t.rate_delta / t.rate_ms * 1000 END WHEN t.cnt > 0 THEN t.vsum / t.cnt END";
  const from = joined(a, d, inner, scope, w.from - want.plan.tier.ms);
  return { sql: `SELECT ${GROUP}, t.b, SUM(${value}) AS sum_v, COUNT(${value}) AS count_v FROM ${from} GROUP BY ${GROUP}, t.b HAVING COUNT(${value}) > 0`, args: a.list };
}

/** Each series' histogram per tier bucket, with its group: these databases have no sum over a list, so code adds them up. */
export function rowGroupHistsSql(d: RowDialect, scope: MetricSqlScope, w: TimeWindow, tier: Tier): MetricSql {
  const a = new MetricArgs(d);
  const cols = "bucket_ms, h_count, h_sum, h_min, h_max, h_bounds, h_counts";
  const where = scoped(a, scope, () => ["h_count > 0", `bucket_ms > ${a.p(w.from - tier.ms)}`, `bucket_ms < ${a.p(w.to)}`]);
  const from = joined(a, d, `SELECT ${seriesId(d)}, ${cols} FROM ${metricTable(tier)} WHERE ${where}`, scope, w.from - tier.ms);
  return { sql: `SELECT ${GROUP}, ${cols.split(", ").map((c) => `t.${c}`).join(", ")} FROM ${from}`, args: a.list };
}
