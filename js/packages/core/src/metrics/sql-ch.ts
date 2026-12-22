// ClickHouse forms of the metric reads: raw parts added up in the query, never a merged FINAL view, and every sum done in the database.
import type { TimeWindow } from "../stats/common.js";

const KEYS = "project_id, env, series_key";

/** The newest version of each series in `where`, with the columns asked for. A tuple, so argMax keeps a null value. */
export function chMetricSeries(columns: string, where: string): string {
  const list = columns.split(", ");
  const picked = list.map((c, i) => `m.${i + 1} AS ${c}`).join(", ");
  return `SELECT ${KEYS}, ${picked} FROM (SELECT ${KEYS}, argMax(tuple(${columns}), ver) AS m FROM metric_series_t WHERE ${where} GROUP BY ${KEYS})`;
}

/** Per series, its first and last values over the segments, as one row that is both ends (rf = 1 and rl = 1). */
export function chMetricEnds(segments: readonly { table: string; where: string }[]): string {
  const branch = (s: { table: string; where: string }) =>
    `SELECT ${KEYS}, min(first_ms) AS fm, argMinMerge(first_v) AS fv, max(last_ms) AS lm, argMaxMerge(last_v) AS lv FROM ${s.table}_t WHERE ${s.where} GROUP BY ${KEYS}`;
  const cols = "min(fm) AS first_ms, argMin(tuple(fv), fm).1 AS first_v, max(lm) AS last_ms, argMax(tuple(lv), lm).1 AS last_v, 1 AS rf, 1 AS rl";
  return `SELECT project_id AS project, env, series_key, ${cols} FROM (${segments.map(branch).join(" UNION ALL ")}) GROUP BY ${KEYS}`;
}

/** Page bucket (`b`) and share for each row of `inner` (tier buckets by `bucket_ms`), one row per page bucket it overlaps. */
export function chSpread(inner: string, columns: string, w: TimeWindow, n: number, ms: number): string {
  const [size, from, to] = [(w.to - w.from) / n, `toFloat64(${w.from})`, `toFloat64(${w.to})`];
  const lo = `greatest(bucket_ms, ${from})`;
  const hi = `least(bucket_ms + ${ms}, ${to})`;
  const at = `arrayJoin(range(toUInt32(floor((${lo} - ${from}) / ${size})), toUInt32(least(${n}, ceil((${hi} - ${from}) / ${size})))))`;
  const share = `(least(${hi}, ${from} + (b + 1) * ${size}) - greatest(${lo}, ${from} + b * ${size})) / ${ms}`;
  return `SELECT ${KEYS}, ${columns}, ${at} AS b, ${share} AS share FROM (${inner})`;
}

/** Per series and page bucket, each tier bucket shared out over the page buckets it overlaps. Extremes and times stay as they are. */
export function chMetricSplit(table: string, where: string, w: TimeWindow, n: number, ms: number): string {
  const [sums, mins, maxes] = [["cnt", "vsum", "rate_delta", "rate_ms"], ["vmin", "first_ms"], ["vmax", "last_ms"]];
  const cols = [...sums, ...mins, ...maxes];
  const spread = chSpread(`SELECT ${KEYS}, bucket_ms, ${cols.join(", ")} FROM ${table} WHERE ${where}`, cols.join(", "), w, n, ms);
  const agg = [...sums.map((c) => `sum(${c} * share) AS ${c}`), ...mins.map((c) => `min(${c}) AS ${c}`), ...maxes.map((c) => `max(${c}) AS ${c}`)].join(", ");
  return `SELECT project_id AS project, env, series_key, b, ${agg} FROM (${spread}) WHERE share > 0 GROUP BY ${KEYS}, b`;
}

/** Per series and tier bucket, its merged histogram, like the FINAL view's row but reading only the asked rows. */
export function chMetricHists(table: string, where: string): string {
  const cols = "sum(h_count) AS hc, sum(h_sum) AS hs, min(h_min) AS lo, max(h_max) AS hi, argMaxMerge(h_bounds) AS hb, argMaxMerge(h_counts) AS hn";
  const inner = `SELECT ${KEYS}, bucket_ms, ${cols} FROM ${table} WHERE ${where} GROUP BY ${KEYS}, bucket_ms HAVING hc > 0`;
  return `SELECT project_id AS project, env, series_key, bucket_ms, hc AS h_count, hs AS h_sum, lo AS h_min, hi AS h_max, hb AS h_bounds, hn AS h_counts FROM (${inner})`;
}
