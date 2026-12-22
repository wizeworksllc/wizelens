// Series on ClickHouse: the database spreads tier buckets over page buckets, leaves out the keys a page does not need, and sends one packed row per key.
import type { TimeWindow } from "../../stats/common.js";
import { type Agg, emptyAgg, trimAgg } from "../agg.js";
import { KIND_SPEC } from "../kinds.js";
import type { SeriesNeed, SeriesRows } from "../needs.js";
import { planSeries, type Tier } from "../window.js";
import { lit, msLit, num, type SqlSource, SqlText } from "./dialect.js";
import { pairsOf } from "./rollup-ch.js";
import { keyCols, shownKey } from "./rollup-keys.js";
import { kindWhere } from "./rollup-where.js";

type Row = Record<string, unknown>;
type Plan = { tier: Tier; mode: "sql" | "split" };

/** One series read: what it needs, over which window, from which tier. */
interface Read {
  src: SqlSource;
  need: SeriesNeed;
  w: TimeWindow;
  plan: Plan;
  /** The tier for the window that decides which keys are busy. */
  busyPlan: Plan | null;
}

/** Tier rows of a series with their page bucket `b` and share of it: the bucket holding the middle, or each one overlapped. */
function placedSql(q: SqlText, src: SqlSource, need: SeriesNeed, w: TimeWindow, plan: Plan, table: string, cols: readonly string[]): string {
  const ms = plan.tier.ms;
  const split = plan.mode === "split";
  const [from, size] = [msLit(q.d, w.from), lit((w.to - w.from) / need.buckets)];
  const k = need.split ? `${keyCols(src, need.kind)}, ` : "";
  const lo = `greatest(bucket_ms, ${from})`;
  const hi = `least(bucket_ms + ${lit(ms)}, ${msLit(q.d, w.to)})`;
  const last = lit(need.buckets - 1);
  const b = split
    ? `arrayJoin(range(toUInt32(floor((${lo} - ${from}) / ${size})), toUInt32(least(${lit(need.buckets)}, ceil((${hi} - ${from}) / ${size})))))`
    : `toUInt32(least(${last}, floor((bucket_ms + ${lit(ms / 2)} - ${from}) / ${size})))`;
  const share = split ? `greatest(0, least(${hi}, ${from} + (b + 1) * ${size}) - greatest(${lo}, ${from} + b * ${size})) / ${lit(ms)}` : "1";
  const pad = split ? ms : ms / 2;
  const range = [`bucket_ms ${split ? ">" : ">="} ${msLit(q.d, w.from - pad)}`, `bucket_ms < ${msLit(q.d, split ? w.to : w.to - pad)}`];
  const where = [...kindWhere(q, src, need.kind, need.filter), ...range].join(" AND ");
  return `SELECT ${k}${b} AS b, ${share} AS share, ${cols.join(", ")} FROM ${table}_t WHERE ${where}`;
}

/** The key is one of the busy ones, found by the database in the need's busy window. */
function busyWhere(q: SqlText, r: Read): string {
  const { busy } = r.need;
  if (!busy || !r.busyPlan) return "";
  const k = keyCols(r.src, r.need.kind);
  const rows = placedSql(q, r.src, r.need, busy.window, r.busyPlan, r.busyPlan.tier.table, ["n", "err"]);
  return ` AND (${k}) IN (SELECT ${k} FROM (${rows}) GROUP BY ${k}, b HAVING sum(n * share) >= ${lit(busy.n)} OR sum(err * share) >= ${lit(busy.err)})`;
}

const rowsOf = (q: SqlText, r: Read, table: string, cols: readonly string[]): string => placedSql(q, r.src, r.need, r.w, r.plan, table, cols) + busyWhere(q, r);

/** Key columns to select, and the GROUP BY that makes one row per key. */
const keysOf = (r: Read): { k: string; byKeys: string } => {
  const k = keyCols(r.src, r.need.kind);
  return r.need.split ? { k: `${k}, `, byKeys: ` GROUP BY ${k}` } : { k: "", byKeys: "" };
};

const binsSql = (q: SqlText, r: Read, k: string): string =>
  `SELECT ${k}b, bin, sum(cnt * share) AS total FROM (${rowsOf(q, r, r.plan.tier.hist, ["bin", "cnt"])}) GROUP BY ${k}b, bin HAVING abs(total) > 1e-9`;

/** Per key, its histogram as [bucket, bin, count]. */
function histSql(q: SqlText, r: Read): string {
  const { k, byKeys } = keysOf(r);
  return `SELECT ${k}groupArray((b, bin, total)) AS v FROM (${binsSql(q, r, k)})${byKeys}`;
}

/** Per key, only the bin of each bucket's 95th percentile, holding all its items: `histPercentile` reads the same value from it as from every bin. */
function p95Sql(q: SqlText, r: Read): string {
  const { k, byKeys } = keysOf(r);
  const counts = `SELECT ${k}b, sum(n * share) AS items FROM (${rowsOf(q, r, r.plan.tier.table, ["n"])}) GROUP BY ${k}b HAVING items > 1e-9`;
  const bins = `SELECT ${k}b, arraySort(groupArray((bin, total))) AS list FROM (${binsSql(q, r, k)}) WHERE total > 0 GROUP BY ${k}b`;
  const rank = "least(items - 1, greatest(0, ceil(0.95 * items) - 1))";
  const at = `arrayFirstIndex(c -> c > ${rank} + 1e-9, arrayCumSum(arrayMap(x -> x.2, list)))`;
  return `SELECT ${k}groupArray((b, list[if(${at} = 0, length(list), ${at})].1, items)) AS v FROM (${bins}) AS x INNER JOIN (${counts}) AS y USING (${k}b)${byKeys}`;
}

/** A kind per page bucket, summed over keys or per key: one row per key, holding its buckets. */
export async function seriesCh(src: SqlSource, need: SeriesNeed, w: TimeWindow, now: number, retentionMs: number): Promise<SeriesRows> {
  const spec = KIND_SPEC[need.kind];
  const fresh = () => Array.from({ length: need.buckets }, () => trimAgg(emptyAgg(spec.hist), { hist: !!need.hist, times: false }));
  const byKey: Record<string, Agg[]> = need.split ? {} : { "": fresh() };
  if (w.to <= w.from) return { byKey };
  const plan = (x: TimeWindow) => planSeries(x, need.buckets, now, retentionMs);
  const r: Read = { src, need, w, plan: plan(w), busyPlan: need.busy ? plan(need.busy.window) : null };
  const read = (build: (q: SqlText) => string) => {
    const q = new SqlText(src.d);
    const sql = build(q);
    return src.run.all(sql, q.params);
  };
  const cols = ["n", "err", "sum_v", ...spec.counters.map((_, i) => `c${i}`)];
  const sums = cols.map((c, i) => `sum(${c} * share) AS v${i}`).join(", ");
  const { k, byKeys } = keysOf(r);
  const values = (q: SqlText) => `SELECT ${k}groupArray((b, ${cols.map((_, i) => `v${i}`).join(", ")})) AS v FROM (SELECT ${k}b, ${sums} FROM (${rowsOf(q, r, r.plan.tier.table, cols)}) GROUP BY ${k}b HAVING v0 > 1e-9)${byKeys}`;
  const bins = need.hist && spec.hist ? read((q) => (need.hist === "p95" ? p95Sql(q, r) : histSql(q, r))) : [];
  const [rows, hists] = await Promise.all([read(values), bins]);
  const keyOf = (x: Row) => (need.split ? shownKey(src, need.kind, x) : "");
  for (const x of rows) {
    const list = (byKey[keyOf(x)] ??= fresh());
    for (const [b, n, err, sum, ...c] of pairsOf(x.v)) {
      const a = list[num(b)]!;
      [a.n, a.err, a.sum] = [num(n), num(err), num(sum)];
      c.forEach((v, i) => (a.c[i] = num(v)));
    }
  }
  for (const x of hists) {
    const list = byKey[keyOf(x)];
    if (list) for (const [b, bin, cnt] of pairsOf(x.v)) list[num(b)]!.hist![num(bin)] = num(cnt);
  }
  return { byKey };
}
