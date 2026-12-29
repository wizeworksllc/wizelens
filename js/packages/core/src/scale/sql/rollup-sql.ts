// Rollup reads: groups (totals per key over the planned tier segments) and series (per page bucket), shaped like the memory executor's.
import type { TimeWindow } from "../../stats/common.js";
import { type Agg, emptyAgg, trimAgg } from "../agg.js";
import { KIND_SPEC, type KindSpec } from "../kinds.js";
import { type AggOrder, type GroupNeed, type GroupRows, type SeriesNeed, type SeriesRows } from "../needs.js";
import { planSeries, planTotals, type Segment, spreadBucket, type Tier } from "../window.js";
import { collate, floorOf, lit, msLit, num, type SqlSource, SqlText } from "./dialect.js";
import { keyCols, keyIn, shownKey, shownTop } from "./rollup-keys.js";
import { kindWhere } from "./rollup-where.js";
import { idsOfText } from "./write-sql.js";

const COUNTERS = ["c0", "c1", "c2", "c3", "c4", "c5"];
const VALUES = ["n", "err", "sum_v", ...COUNTERS];
const IDS_BUCKETS = 3;

type Row = Record<string, unknown>;

// ClickHouse sums raw rollup rows (merged FINAL views cost 3-4 times as much); a row may hold part of a bucket, so "n > 0.5" moves to the key, and a bucket netted to zero adds nothing but may stretch first and last seen.
const sumTable = (src: SqlSource, name: string): string => (src.d.name === "ch" ? `${name}_t` : name);
const liveRow = (src: SqlSource): string[] => (src.d.name === "ch" ? [] : ["n > 0.5"]);

interface Branches {
  segs: readonly Segment[];
  table: (t: Tier) => string;
  cols: (weight: number) => string;
  /** Extra conditions, built per branch so parameters stay in text order. */
  extra: (q: SqlText) => string[];
}

/** One UNION ALL branch per segment. */
function branches(q: SqlText, src: SqlSource, need: GroupNeed, b: Branches): string {
  return b.segs
    .map((s) => {
      const cols = b.cols(s.weight);
      const where = [...kindWhere(q, src, need.kind, need.filter), ...b.extra(q), `bucket_ms >= ${msLit(q.d, s.from)}`, `bucket_ms < ${msLit(q.d, s.to)}`];
      return `SELECT ${cols} FROM ${b.table(s.tier)} WHERE ${where.join(" AND ")}`;
    })
    .join(" UNION ALL ");
}

const weighted = (cols: readonly string[], w: number) => cols.map((c) => (w === 1 ? c : `${c} * ${lit(w)} AS ${c}`)).join(", ");

function orderExpr(by: AggOrder): string {
  if (by === "rate") return "SUM(err) * 1.0 / SUM(n)";
  if (by === "avg") return "SUM(sum_v) / SUM(n)";
  if (by === "lastMs") return "MAX(last_ms)";
  return `SUM(${by === "sum" ? "sum_v" : by})`;
}

/** The totals of each group; `ordered` adds the need's order and page. */
export function totalsSql(q: SqlText, src: SqlSource, need: GroupNeed, segs: readonly Segment[], ordered: boolean): string {
  const k = keyCols(src, need.kind);
  const inner = branches(q, src, need, { segs, table: (t) => sumTable(src, t.table), cols: (w) => `${k}, ${weighted(VALUES, w)}, first_ms, last_ms`, extra: () => liveRow(src) });
  const sums = VALUES.map((c) => `SUM(${c}) AS ${c}`).join(", ");
  const o = ordered ? need.order : undefined;
  const offset = o?.offset ? ` OFFSET ${lit(Math.max(0, Math.floor(o.offset)))}` : "";
  const limit = o && Number.isFinite(o.limit) ? ` LIMIT ${lit(Math.max(0, Math.floor(o.limit)))}${offset}` : "";
  const tie = k === "key" ? collate(src.d, "key") : `${collate(src.d, "key")}, ${src.d.project}`;
  const order = o ? ` ORDER BY ${orderExpr(o.by)} ${o.desc ? "DESC" : "ASC"}, ${tie}${limit}` : "";
  const having = need.having ? ` AND ${orderExpr(need.having.by)} >= ${lit(need.having.min)}` : "";
  return `SELECT ${k}, ${sums}, MIN(first_ms) AS first_ms, MAX(last_ms) AS last_ms, COUNT(*) OVER () AS total FROM (${inner}) s GROUP BY ${k} HAVING SUM(n) > 0.5${having}${order}`;
}

/** A group row as the memory executor trims it: extras only when asked for. */
export function groupAgg(r: Row, spec: KindSpec, need: GroupNeed, rounded: boolean): Agg {
  const whole = (v: number, i: number) => (rounded && (i < 0 || spec.ints.includes(i)) ? Math.round(v) : v);
  const a = emptyAgg(!!need.hist && spec.hist);
  a.n = whole(num(r.n), -1);
  a.err = whole(num(r.err), -1);
  a.sum = num(r.sum_v);
  a.c = COUNTERS.map((c, i) => whole(num(r[c]), i));
  a.firstMs = num(r.first_ms);
  a.lastMs = num(r.last_ms);
  return trimAgg(a, { hist: !!need.hist, times: true });
}

async function addHists(src: SqlSource, need: GroupNeed, segs: readonly Segment[], rows: GroupRows["rows"], keys: string[] | null): Promise<void> {
  const q = new SqlText(src.d);
  const k = keyCols(src, need.kind);
  const extra = (x: SqlText) => (keys ? [keyIn(x, src, need.kind, keys)] : []);
  const inner = branches(q, src, need, { segs, table: (t) => sumTable(src, t.hist), cols: (w) => `${k}, bin, ${weighted(["cnt"], w)}`, extra });
  const byKey = new Map(rows.map((r) => [r.key, r.agg]));
  for (const h of await src.run.all(`SELECT ${k}, bin, SUM(cnt) AS cnt FROM (${inner}) s GROUP BY ${k}, bin`, q.params)) {
    const a = byKey.get(shownKey(src, need.kind, h));
    const cnt = num(h.cnt);
    if (a?.hist && Math.abs(cnt) > 1e-9) a.hist[num(h.bin)] = cnt;
  }
}

/** Ranked rows per key over the segments: the best top, or the newest buckets' ids. */
async function rankedRows(src: SqlSource, need: GroupNeed, segs: readonly Segment[], keys: string[] | null, what: "top" | "ids"): Promise<Row[]> {
  const q = new SqlText(src.d);
  const k = keyCols(src, need.kind);
  const cols = what === "top" ? `${k}, top, top_rank, last_ms` : `${k}, ids, last_ms`;
  const has = what === "top" ? "top IS NOT NULL" : "ids <> ''";
  const extra = (x: SqlText) => ["n > 0.5", has, ...(keys ? [keyIn(x, src, need.kind, keys)] : [])];
  const inner = branches(q, src, need, { segs, table: (t) => t.table, cols: () => cols, extra });
  const rank = what === "top" ? "top_rank DESC, last_ms DESC" : "last_ms DESC";
  const keep = what === "top" ? "rn = 1" : `rn <= ${IDS_BUCKETS}`;
  const sql = `SELECT * FROM (SELECT ${cols}, ROW_NUMBER() OVER (PARTITION BY ${k} ORDER BY ${rank}) AS rn FROM (${inner}) s) t WHERE ${keep}`;
  return src.run.all(sql, q.params);
}

async function addTops(src: SqlSource, need: GroupNeed, segs: readonly Segment[], rows: GroupRows["rows"], keys: string[] | null): Promise<void> {
  const byKey = new Map(rows.map((r) => [r.key, r.agg]));
  for (const t of await rankedRows(src, need, segs, keys, "top")) {
    const a = byKey.get(shownKey(src, need.kind, t));
    if (!a) continue;
    a.top = shownTop(src, need.kind, t, parseTop(t.top));
    a.topRank = a.top === null ? 0 : num(t.top_rank);
  }
}

async function addIds(src: SqlSource, need: GroupNeed, segs: readonly Segment[], rows: GroupRows["rows"], keys: string[] | null): Promise<void> {
  const ranked = (await rankedRows(src, need, segs, keys, "ids")).sort((a, b) => num(a.rn) - num(b.rn));
  const cap = KIND_SPEC[need.kind].ids;
  const byKey = new Map(rows.map((r) => [r.key, r.agg]));
  for (const r of ranked) {
    const a = byKey.get(shownKey(src, need.kind, r));
    if (a) a.ids = [...new Set([...a.ids, ...idsOfText(String(r.ids))])].slice(0, cap);
  }
}

export function parseTop(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  try {
    return JSON.parse(String(v)) as unknown;
  } catch {
    return null;
  }
}

export const byKeyOrder = (x: { key: string }, y: { key: string }) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0);

/** How many groups match, for a page past the last one (it returns no row to carry the count). */
export async function countGroups(src: SqlSource, need: GroupNeed, segs: readonly Segment[]): Promise<number> {
  const q = new SqlText(src.d);
  const [row] = await src.run.all(`SELECT COUNT(*) AS total FROM (${totalsSql(q, src, need, segs, false)}) c`, q.params);
  return row ? num(row.total) : 0;
}

/** Groups of one kind over a window, from the tier segments that cover it. */
export async function groupsSql(src: SqlSource, need: GroupNeed, w: TimeWindow, now: number, retentionMs: number): Promise<GroupRows> {
  const spec = KIND_SPEC[need.kind];
  const segs = planTotals(w, now, retentionMs);
  if (!segs.length) return { rows: [], total: 0 };
  if (need.order?.limit === 0) return { rows: [], total: await countGroups(src, need, segs) };
  const q = new SqlText(src.d);
  const found = await src.run.all(totalsSql(q, src, need, segs, true), q.params);
  const rounded = segs.some((s) => s.weight < 1);
  const all = found.map((r) => ({ key: shownKey(src, need.kind, r), agg: groupAgg(r, spec, need, rounded) }));
  const total = found.length ? num(found[0]!.total) : need.order?.offset ? await countGroups(src, need, segs) : 0;
  const rows = need.order ? all : all.sort(byKeyOrder);
  const keys = rows.length < total ? rows.map((r) => r.key) : null;
  if (rows.length && need.hist && spec.hist) await addHists(src, need, segs, rows, keys);
  if (rows.length && need.top && spec.top) await addTops(src, need, segs, rows, keys);
  if (rows.length && need.ids && spec.ids > 0) await addIds(src, need, segs, rows, keys);
  return { rows, total };
}

interface SeriesPlan {
  tier: Tier;
  mode: "sql" | "split";
}

/** Series rows per key and bucket: page bucket index ("sql") or tier bucket start ("split"). */
function seriesSql(q: SqlText, src: SqlSource, need: SeriesNeed, w: TimeWindow, plan: SeriesPlan, hist: boolean): string {
  const t = plan.tier;
  const half = t.ms / 2;
  const key = need.split ? `${keyCols(src, need.kind)}, ` : "";
  const b = plan.mode === "sql" ? floorOf(src.d, `((bucket_ms + ${lit(half)} - ${lit(w.from)}) / ${lit(w.to - w.from)}) * ${lit(need.buckets)}`) : "bucket_ms";
  // The bucket's middle is in the window; written on the column alone so the sort key can answer it.
  const range = plan.mode === "sql"
    ? [`bucket_ms >= ${msLit(q.d, w.from - half)}`, `bucket_ms < ${msLit(q.d, w.to - half)}`]
    : [`bucket_ms > ${msLit(q.d, w.from - t.ms)}`, `bucket_ms < ${msLit(q.d, w.to)}`];
  const cols = hist ? ["bin", "cnt"] : VALUES;
  const where = [...kindWhere(q, src, need.kind, need.filter), ...(hist ? [] : liveRow(src)), ...range];
  const inner = `SELECT ${key}${b} AS b, ${cols.join(", ")} FROM ${sumTable(src, hist ? t.hist : t.table)} WHERE ${where.join(" AND ")}`;
  const sums = hist ? "bin, SUM(cnt) AS cnt" : VALUES.map((c) => `SUM(${c}) AS ${c}`).join(", ");
  return `SELECT ${key}b, ${sums} FROM (${inner}) s GROUP BY ${key}b${hist ? ", bin" : " HAVING SUM(n) > 0.5"}`;
}

/** Where a row lands: one page bucket, or its overlap with each. */
function targetsOf(r: Row, plan: SeriesPlan, w: TimeWindow, buckets: number): { index: number; share: number }[] {
  if (plan.mode === "split") return spreadBucket(num(r.b), plan.tier.ms, w, buckets);
  const i = num(r.b);
  return i >= 0 ? [{ index: Math.min(buckets - 1, i), share: 1 }] : [];
}

function addRow(a: Agg, r: Row, share: number): void {
  a.n += num(r.n) * share;
  a.err += num(r.err) * share;
  a.sum += num(r.sum_v) * share;
  COUNTERS.forEach((c, i) => (a.c[i] = a.c[i]! + num(r[c]) * share));
}

/** A kind per page bucket, summed over keys or per key, like the memory executor. */
export async function seriesSqlRows(src: SqlSource, need: SeriesNeed, w: TimeWindow, now: number, retentionMs: number): Promise<SeriesRows> {
  const spec = KIND_SPEC[need.kind];
  const fresh = () => Array.from({ length: need.buckets }, () => trimAgg(emptyAgg(spec.hist), { hist: !!need.hist, times: false }));
  const byKey: Record<string, Agg[]> = need.split ? {} : { "": fresh() };
  if (w.to <= w.from) return { byKey };
  const plan = planSeries(w, need.buckets, now, retentionMs);
  const q = new SqlText(src.d);
  for (const r of await src.run.all(seriesSql(q, src, need, w, plan, false), q.params)) {
    const targets = targetsOf(r, plan, w, need.buckets);
    if (!targets.length) continue;
    const list = (byKey[need.split ? shownKey(src, need.kind, r) : ""] ??= fresh());
    for (const t of targets) addRow(list[t.index]!, r, t.share);
  }
  if (need.hist && spec.hist) await addSeriesHists(src, need, w, plan, byKey);
  return { byKey };
}

async function addSeriesHists(src: SqlSource, need: SeriesNeed, w: TimeWindow, plan: SeriesPlan, byKey: Record<string, Agg[]>): Promise<void> {
  const q = new SqlText(src.d);
  for (const r of await src.run.all(seriesSql(q, src, need, w, plan, true), q.params)) {
    const list = byKey[need.split ? shownKey(src, need.kind, r) : ""];
    for (const t of list ? targetsOf(r, plan, w, need.buckets) : []) {
      const h = list![t.index]!.hist!;
      const bin = num(r.bin);
      const cnt = (h[bin] ?? 0) + num(r.cnt) * t.share;
      if (Math.abs(cnt) > 1e-9) h[bin] = cnt;
      else delete h[bin];
    }
  }
}
