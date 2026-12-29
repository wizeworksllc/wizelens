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

/** One read of the same series over several windows of one length: ClickHouse plans every copy of a query, so the windows share one. */
interface Read {
  src: SqlSource;
  need: SeriesNeed;
  windows: readonly TimeWindow[];
  plan: Plan;
  /** The tier for the window that decides which keys are busy. */
  busyPlan: Plan | null;
}

/** The columns that name one series: its window's place in the read, and its key when split. */
const seriesCols = (r: Read): string => (r.need.split ? `win, ${keyCols(r.src, r.need.kind)}` : "win");

/** The tier rows of every window, with the window's place and start. */
function tierRows(q: SqlText, r: Read, table: string, cols: readonly string[]): string {
  const { need, src, plan } = r;
  const split = plan.mode === "split";
  const pad = split ? plan.tier.ms : plan.tier.ms / 2;
  const k = need.split ? `${keyCols(src, need.kind)}, ` : "";
  const one = (w: TimeWindow, i: number) => {
    const range = [`bucket_ms ${split ? ">" : ">="} ${msLit(q.d, w.from - pad)}`, `bucket_ms < ${msLit(q.d, split ? w.to : w.to - pad)}`];
    return `SELECT ${lit(i)} AS win, ${msLit(q.d, w.from)} AS origin, ${k}bucket_ms, ${cols.join(", ")} FROM ${table}_t WHERE ${[...kindWhere(q, src, need.kind, need.filter), ...range].join(" AND ")}`;
  };
  return r.windows.map(one).join(" UNION ALL ");
}

/** Tier rows with their page bucket `b` and share of it: the bucket holding the middle, or each one overlapped. */
function placedSql(q: SqlText, r: Read, table: string, cols: readonly string[]): string {
  const { need, plan } = r;
  const ms = plan.tier.ms;
  const span = r.windows[0]!.to - r.windows[0]!.from;
  const size = lit(span / need.buckets);
  const lo = "greatest(bucket_ms, origin)";
  const hi = `least(bucket_ms + ${lit(ms)}, origin + ${lit(span)})`;
  const split = plan.mode === "split";
  const b = split
    ? `arrayJoin(range(toUInt32(floor((${lo} - origin) / ${size})), toUInt32(least(${lit(need.buckets)}, ceil((${hi} - origin) / ${size})))))`
    : `toUInt32(least(${lit(need.buckets - 1)}, floor((bucket_ms + ${lit(ms / 2)} - origin) / ${size})))`;
  const share = split ? `greatest(0, least(${hi}, origin + (b + 1) * ${size}) - greatest(${lo}, origin + b * ${size})) / ${lit(ms)}` : "1";
  return `SELECT ${seriesCols(r)}, ${b} AS b, ${share} AS share, ${cols.join(", ")} FROM (${tierRows(q, r, table, cols)})${busyWhere(q, r)}`;
}

/** The key is one of the busy ones, found by the database in the need's busy window. */
function busyWhere(q: SqlText, r: Read): string {
  const { busy } = r.need;
  if (!busy || !r.busyPlan) return "";
  const k = keyCols(r.src, r.need.kind);
  const rows = placedSql(q, { ...r, windows: [busy.window], plan: r.busyPlan, busyPlan: null }, r.busyPlan.tier.table, ["n", "err"]);
  return ` WHERE (${k}) IN (SELECT ${k} FROM (${rows}) GROUP BY ${k}, b HAVING sum(n * share) >= ${lit(busy.n)} OR sum(err * share) >= ${lit(busy.err)})`;
}

const binsSql = (q: SqlText, r: Read): string =>
  `SELECT ${seriesCols(r)}, b, bin, sum(cnt * share) AS total FROM (${placedSql(q, r, r.plan.tier.hist, ["bin", "cnt"])}) GROUP BY ${seriesCols(r)}, b, bin HAVING abs(total) > 1e-9`;

/** Per series, its histogram as [bucket, bin, count]. */
const histSql = (q: SqlText, r: Read): string => `SELECT ${seriesCols(r)}, groupArray((b, bin, total)) AS v FROM (${binsSql(q, r)}) GROUP BY ${seriesCols(r)}`;

/** The columns of a series' values: count, failures, sum, counters. */
const valueCols = (r: Read): string[] => ["n", "err", "sum_v", ...KIND_SPEC[r.need.kind].counters.map((_, i) => `c${i}`)];

/** One row per series and page bucket that has items, its values as v0, v1, and so on. */
function bucketsSql(q: SqlText, r: Read): string {
  const cols = valueCols(r);
  const sums = cols.map((c, i) => `sum(${c} * share) AS v${i}`).join(", ");
  return `SELECT ${seriesCols(r)}, b, ${sums} FROM (${placedSql(q, r, r.plan.tier.table, cols)}) GROUP BY ${seriesCols(r)}, b HAVING v0 > 1e-9`;
}

/** Per series, its values as [bucket, n, err, sum, counters]. */
const valuesSql = (q: SqlText, r: Read): string =>
  `SELECT ${seriesCols(r)}, groupArray((b, ${valueCols(r).map((_, i) => `v${i}`).join(", ")})) AS v FROM (${bucketsSql(q, r)}) GROUP BY ${seriesCols(r)}`;

/** Per series, its values and the bin of each bucket's 95th percentile (-1: none), as [bucket, bin, n, err, sum, counters]. One read, as both need the counts. */
function valuesP95Sql(q: SqlText, r: Read): string {
  const k = seriesCols(r);
  const bins = `SELECT ${k}, b, arraySort(groupArray((bin, total))) AS list FROM (${binsSql(q, r)}) WHERE total > 0 GROUP BY ${k}, b`;
  const rank = "least(v0 - 1, greatest(0, ceil(0.95 * v0) - 1))";
  const at = `arrayFirstIndex(c -> c > ${rank} + 1e-9, arrayCumSum(arrayMap(x -> x.2, list)))`;
  const bin = `if(empty(list), -1, toInt32(list[if(${at} = 0, length(list), ${at})].1))`;
  const values = valueCols(r).map((_, i) => `v${i}`).join(", ");
  return `SELECT ${k}, groupArray((b, ${bin}, ${values})) AS v FROM (${bucketsSql(q, r)}) AS x LEFT JOIN (${bins}) AS y USING (${k}, b) GROUP BY ${k}`;
}

function runText(r: Read, build: (q: SqlText, r: Read) => string): Promise<Row[]> {
  const q = new SqlText(r.src.d);
  const sql = build(q, r);
  return r.src.run.all(sql, q.params);
}

const setValues = (a: Agg, [n, err, sum, ...c]: readonly unknown[]): void => {
  [a.n, a.err, a.sum] = [num(n), num(err), num(sum)];
  c.forEach((v, i) => (a.c[i] = num(v)));
};

/** Runs one read and fills each window's series. */
async function fill(r: Read, out: readonly SeriesRows[], fresh: () => Agg[]): Promise<void> {
  const { need, src } = r;
  const hist = KIND_SPEC[need.kind].hist ? need.hist : undefined;
  const keyOf = (x: Row) => (need.split ? shownKey(src, need.kind, x) : "");
  const listOf = (x: Row) => (out[num(x.win)]!.byKey[keyOf(x)] ??= fresh());
  if (hist === "p95") {
    for (const x of await runText(r, valuesP95Sql)) {
      const list = listOf(x);
      for (const [b, bin, ...values] of pairsOf(x.v)) {
        const a = list[num(b)]!;
        setValues(a, values);
        // The bin of the 95th percentile holds all items: `histPercentile` reads the same value from it as from every bin.
        if (num(bin) >= 0) a.hist![num(bin)] = a.n;
      }
    }
    return;
  }
  const [rows, hists] = await Promise.all([runText(r, valuesSql), hist ? runText(r, histSql) : []]);
  for (const x of rows) {
    const list = listOf(x);
    for (const [b, ...values] of pairsOf(x.v)) setValues(list[num(b)]!, values);
  }
  for (const x of hists) {
    const list = out[num(x.win)]!.byKey[keyOf(x)];
    if (list) for (const [b, bin, cnt] of pairsOf(x.v)) list[num(b)]!.hist![num(bin)] = num(cnt);
  }
}

/** One series over several windows, in their order: per page bucket, summed over keys or per key. Windows of one length and tier share a read. */
export async function seriesCh(src: SqlSource, need: SeriesNeed, windows: readonly TimeWindow[], now: number, retentionMs: number): Promise<SeriesRows[]> {
  const fresh = () => Array.from({ length: need.buckets }, () => trimAgg(emptyAgg(KIND_SPEC[need.kind].hist), { hist: !!need.hist, times: false }));
  const out = windows.map((): SeriesRows => ({ byKey: need.split ? {} : { "": fresh() } }));
  const planOf = (w: TimeWindow) => planSeries(w, need.buckets, now, retentionMs);
  const reads = new Map<string, { plan: Plan; at: number[] }>();
  windows.forEach((w, i) => {
    if (w.to <= w.from) return;
    const plan = planOf(w);
    const id = `${plan.tier.name}|${plan.mode}|${w.to - w.from}`;
    const read = reads.get(id) ?? { plan, at: [] };
    reads.set(id, read);
    read.at.push(i);
  });
  const busyPlan = need.busy ? planOf(need.busy.window) : null;
  await Promise.all([...reads.values()].map(({ plan, at }) => fill({ src, need, windows: at.map((i) => windows[i]!), plan, busyPlan }, at.map((i) => out[i]!), fresh)));
  return out;
}

/** Series needs that differ only in their window, together. */
export function sameSeries(needs: readonly SeriesNeed[]): SeriesNeed[][] {
  const groups = new Map<string, SeriesNeed[]>();
  for (const n of needs) {
    const id = JSON.stringify({ ...n, id: "", window: "" });
    groups.set(id, [...(groups.get(id) ?? []), n]);
  }
  return [...groups.values()];
}
