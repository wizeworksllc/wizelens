// SQL text for metric rollups, for Postgres ($n), SQLite (?), and ClickHouse reads ({pN:Type}). Hosts run it; sql-read.ts turns the rows into MetricData.
import type { Segment, Tier } from "../scale/window.js";
import type { TimeWindow } from "../stats/common.js";
import type { MetricPlacement } from "./from-rollups.js";
import { MetricArgs, type MetricDialect, metricOwnerWhere, metricProjectColumn, type MetricSql, type MetricSqlScope, metricTable } from "./sql-args.js";
import { chMetricEnds, chMetricHists, chMetricSeries, chMetricSplit } from "./sql-ch.js";

/** Rows of the scope. `since` is the earliest bucket read: a series last seen before it has no row there. */
function scopeWhere(a: MetricArgs, s: MetricSqlScope, since: number): string[] {
  const out = metricOwnerWhere(a, s);
  if (s.env !== undefined) out.push(`env = ${a.p(s.env)}`);
  if (s.names) out.push(a.in("name", s.names));
  if (s.keys) out.push(a.in("series_key", s.keys));
  if (s.service !== undefined) {
    const where = [`service = ${a.p(s.service)}`, ...metricOwnerWhere(a, s), `(last_ms >= ${a.p(since)} OR last_ms < 0)`];
    // ClickHouse needs no merged view here: any version of a series says the same service.
    out.push(`series_key IN (SELECT series_key FROM metric_series${a.d === "ch" ? "_t" : ""} WHERE ${where.join(" AND ")})`);
  }
  return out;
}

/** The series a join may meet: the scope's, seen since `since` (-1 is a Postgres placeholder with no point yet). Dead series, such as finished job pods, stay out. */
function seriesWhere(a: MetricArgs, s: MetricSqlScope, since: number): string[] {
  const out = metricOwnerWhere(a, s);
  if (s.env !== undefined) out.push(`env = ${a.p(s.env)}`);
  if (s.names) out.push(a.in("name", s.names));
  if (s.keys) out.push(a.in("series_key", s.keys));
  if (s.service !== undefined) out.push(`service = ${a.p(s.service)}`);
  out.push(`(last_ms >= ${a.p(since)} OR last_ms < 0)`);
  return out;
}

/** Rows that only add up: on ClickHouse the raw parts, which need no merge first. */
const sumTable = (d: MetricDialect, t: Tier): string => (d === "ch" ? `${metricTable(t)}_t` : metricTable(t));
const SERIES_META = "name, service, kind, unit, description, monotonic, temporality, attributes";
const KEYS = (d: MetricDialect) => `${metricProjectColumn(d)} AS project, env, series_key`;
const SUMMED = ["cnt", "vsum", "rate_delta", "rate_ms"];
const AGG = "SUM(cnt) AS cnt, SUM(vsum) AS vsum, MIN(vmin) AS vmin, MAX(vmax) AS vmax, MIN(first_ms) AS first_ms, MAX(last_ms) AS last_ms, SUM(rate_delta) AS rate_delta, SUM(rate_ms) AS rate_ms";

const segmentWhere = (a: MetricArgs, s: Segment, scope: MetricSqlScope): string =>
  [...scopeWhere(a, scope, s.from), `bucket_ms >= ${a.p(s.from)}`, `bucket_ms < ${a.p(s.to)}`].join(" AND ");

/** One segment of the window's totals; partial edge buckets scale the sums by their weight. */
function segmentBranch(a: MetricArgs, s: Segment, scope: MetricSqlScope, ends: boolean): string {
  // A literal, not a placeholder: SQLite needs one value per "?", and the weight is used once per summed column.
  const w = s.weight === 1 ? "" : ` * ${Number(s.weight).toString()}`;
  const cols = ends ? "first_ms, first_v, last_ms, last_v" : `${SUMMED.map((c) => `${c}${w} AS ${c}`).join(", ")}, vmin, vmax, first_ms, last_ms`;
  return `SELECT ${KEYS(a.d)}, ${cols} FROM ${ends ? metricTable(s.tier) : sumTable(a.d, s.tier)} WHERE ${segmentWhere(a, s, scope)}`;
}

const union = (a: MetricArgs, segments: readonly Segment[], scope: MetricSqlScope, ends: boolean) => segments.map((s) => segmentBranch(a, s, scope, ends)).join(" UNION ALL ");

/** Per series over the window: sums and extremes, joined with the series' name, kind, unit, and attributes. */
export function metricTotalsSql(d: MetricDialect, scope: MetricSqlScope, segments: readonly Segment[]): MetricSql | null {
  if (segments.length === 0) return null;
  const a = new MetricArgs(d);
  const inner = `SELECT project, env, series_key, ${AGG} FROM (${union(a, segments, scope, false)}) u GROUP BY project, env, series_key HAVING SUM(cnt) > 0`;
  const meta = "s.name, s.service, s.kind, s.unit, s.description, s.monotonic, s.temporality, s.attributes";
  const cols = "t.cnt, t.vsum, t.vmin, t.vmax, t.first_ms, t.last_ms, t.rate_delta, t.rate_ms";
  const pc = metricProjectColumn(d);
  // A hash join reads its whole right side: only the scope's live series, never the table.
  const since = Math.min(...segments.map((s) => s.from));
  const where = seriesWhere(a, scope, since).join(" AND ");
  const right = d === "ch" ? chMetricSeries(SERIES_META, where) : `SELECT ${pc}, env, series_key, ${SERIES_META} FROM metric_series WHERE ${where}`;
  const join = `s.${pc} = t.project AND s.env = t.env AND s.series_key = t.series_key`;
  const sql = `SELECT t.project, t.env, t.series_key, ${meta}, ${cols} FROM (${inner}) t JOIN (${right}) s ON ${join} ORDER BY t.project, t.env, t.series_key`;
  return { sql, args: a.list };
}

/** Per series, the oldest and the newest bucket's first and last values (rf = 1 and rl = 1). */
export function metricEndsSql(d: MetricDialect, scope: MetricSqlScope, segments: readonly Segment[]): MetricSql | null {
  if (segments.length === 0) return null;
  const a = new MetricArgs(d);
  if (d === "ch") return { sql: chMetricEnds(segments.map((s) => ({ table: metricTable(s.tier), where: segmentWhere(a, s, scope) }))), args: a.list };
  const part = "PARTITION BY project, env, series_key";
  const ranked = `SELECT project, env, series_key, first_ms, first_v, last_ms, last_v, ROW_NUMBER() OVER (${part} ORDER BY first_ms) AS rf,
    ROW_NUMBER() OVER (${part} ORDER BY last_ms DESC) AS rl FROM (${union(a, segments, scope, true)}) u`;
  return { sql: `SELECT project, env, series_key, first_ms, first_v, last_ms, last_v, rf, rl FROM (${ranked}) x WHERE rf = 1 OR rl = 1`, args: a.list };
}

/** Per series and page bucket (`b`): SQL assigns tier buckets by midpoint. In "split" mode ClickHouse shares each tier bucket out itself; the others give one row per tier bucket (`bucket_ms`). */
export function metricBucketsSql(d: MetricDialect, scope: MetricSqlScope, w: TimeWindow, n: number, plan: NonNullable<MetricPlacement>): MetricSql {
  const a = new MetricArgs(d);
  const table = sumTable(d, plan.tier);
  if (plan.mode === "split") {
    const where = [...scopeWhere(a, scope, w.from - plan.tier.ms), `bucket_ms > ${a.p(w.from - plan.tier.ms)}`, `bucket_ms < ${a.p(w.to)}`];
    if (d === "ch") return { sql: chMetricSplit(table, where.join(" AND "), w, n, plan.tier.ms), args: a.list };
    const cols = "cnt, vsum, vmin, vmax, first_ms, last_ms, rate_delta, rate_ms";
    return { sql: `SELECT ${KEYS(d)}, bucket_ms, ${cols} FROM ${table} WHERE ${where.join(" AND ")}`, args: a.list };
  }
  const half = plan.tier.ms / 2;
  const div = `(bucket_ms + ${a.p(half)} - ${a.p(w.from)}) / ${a.p((w.to - w.from) / n)}`;
  const b = d === "sqlite" ? `CAST(${div} AS INTEGER)` : `FLOOR(${div})`;
  const head = `SELECT ${KEYS(d)}, ${b} AS b, ${AGG} FROM ${table}`;
  const where = [...scopeWhere(a, scope, w.from - plan.tier.ms), `bucket_ms + ${a.p(half)} >= ${a.p(w.from)}`, `bucket_ms + ${a.p(half)} < ${a.p(w.to)}`];
  return { sql: `${head} WHERE ${where.join(" AND ")} GROUP BY 1, 2, 3, 4`, args: a.list };
}

/** Tier buckets with histogram counts that touch the window; TS places and merges them. */
export function metricHistRowsSql(d: MetricDialect, scope: MetricSqlScope, w: TimeWindow, tier: Tier): MetricSql {
  const a = new MetricArgs(d);
  const where = [...scopeWhere(a, scope, w.from - tier.ms), ...(d === "ch" ? [] : ["h_count > 0"]), `bucket_ms > ${a.p(w.from - tier.ms)}`, `bucket_ms < ${a.p(w.to)}`];
  if (d === "ch") return { sql: chMetricHists(sumTable(d, tier), where.join(" AND ")), args: a.list };
  const cols = "bucket_ms, h_count, h_sum, h_min, h_max, h_bounds, h_counts";
  return { sql: `SELECT ${KEYS(d)}, ${cols} FROM ${metricTable(tier)} WHERE ${where.join(" AND ")}`, args: a.list };
}

/** Bucket sums of gauge values in the window, for alert percentiles. */
export function metricGaugeValuesSql(d: MetricDialect, scope: MetricSqlScope, w: TimeWindow, tier: Tier): MetricSql {
  const a = new MetricArgs(d);
  const where = [...scopeWhere(a, scope, w.from), "vmin IS NOT NULL", `bucket_ms >= ${a.p(w.from)}`, `bucket_ms < ${a.p(w.to)}`];
  return { sql: `SELECT ${KEYS(d)}, vsum, cnt FROM ${metricTable(tier)} WHERE ${where.join(" AND ")}`, args: a.list };
}
