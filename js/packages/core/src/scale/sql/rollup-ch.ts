// Rollup reads on ClickHouse: the database adds up, spreads, ranks, and packs each key into one row. A need's parts start together, so they go as one statement and agree with each other.
import type { TimeWindow } from "../../stats/common.js";
import { KIND_SPEC } from "../kinds.js";
import type { GroupNeed, GroupRows } from "../needs.js";
import { planTotals, type Segment } from "../window.js";
import { lit, msLit, num, type SqlSource, SqlText } from "./dialect.js";
import { keyCols, shownKey, shownTop } from "./rollup-keys.js";
import { byKeyOrder, countGroups, groupAgg, parseTop, totalsSql } from "./rollup-sql.js";
import { kindWhere } from "./rollup-where.js";
import { IDS_MAX, idsOfText, NONE_LOW } from "./write-sql.js";

type Row = Record<string, unknown>;
type Pairs = readonly (readonly unknown[])[];

const IDS_BUCKETS = 3;
export const pairsOf = (v: unknown): Pairs => (Array.isArray(v) ? (v as Pairs) : []);

interface Read {
  src: SqlSource;
  need: GroupNeed;
  segs: readonly Segment[];
  /** True when the need shows only some of the groups: its extras read those keys only. */
  paged: boolean;
}

/** Conditions for one segment of an extra read. The shown keys are found by the database: a list of keys can pass its size limit for one value. */
function extraWhere(q: SqlText, r: Read, s: Segment): string {
  const k = keyCols(r.src, r.need.kind);
  const shown = r.paged ? [`(${k}) IN (SELECT ${k} FROM (${totalsSql(q, r.src, r.need, r.segs, true)}))`] : [];
  // The page's parameters come first in the text, as they are collected first.
  return [...shown, ...kindWhere(q, r.src, r.need.kind, r.need.filter), `bucket_ms >= ${msLit(q.d, s.from)}`, `bucket_ms < ${msLit(q.d, s.to)}`].join(" AND ");
}

const union = (segs: readonly Segment[], one: (s: Segment) => string): string => segs.map(one).join(" UNION ALL ");

async function runText(r: Read, build: (q: SqlText, k: string) => string): Promise<Row[]> {
  const q = new SqlText(r.src.d);
  const sql = build(q, keyCols(r.src, r.need.kind));
  return r.src.run.all(sql, q.params);
}

/** Per key, its histogram as [bin, count] pairs. */
const histRows = (r: Read) =>
  runText(r, (q, k) => {
    const inner = union(r.segs, (s) => `SELECT ${k}, bin, cnt * ${lit(s.weight)} AS cnt FROM ${s.tier.hist}_t WHERE ${extraWhere(q, r, s)}`);
    return `SELECT ${k}, groupArray((bin, total)) AS h FROM (SELECT ${k}, bin, sum(cnt) AS total FROM (${inner}) GROUP BY ${k}, bin HAVING abs(total) > 1e-9) GROUP BY ${k}`;
  });

/** Per key, the bucket with the best example, from the small columns. A bucket without one has the lowest rank. */
function winnersSql(q: SqlText, r: Read, k: string): string {
  const rank = "max(top_rank)";
  const buckets = union(r.segs, (s) => `SELECT ${k}, '${s.tier.table}' AS tier, bucket_ms, ${rank} AS r, max(last_ms) AS l FROM ${s.tier.table}_t WHERE ${extraWhere(q, r, s)}
    GROUP BY ${k}, bucket_ms HAVING sum(n) > 0.5 AND ${rank} > ${NONE_LOW}`);
  return `SELECT ${k}, tier, bucket_ms, r, l FROM (${buckets}) ORDER BY r DESC, l DESC, tier, bucket_ms LIMIT 1 BY ${k}`;
}

/** Per key, its best example, reading the wide `top` column only in the winning buckets. */
const topRows = (r: Read) =>
  runText(r, (q, k) => {
    const tables = [...new Set(r.segs.map((s) => s.tier.table))];
    const one = (t: string) => `SELECT ${k}, max(top_rank) AS r, max(last_ms) AS l, argMaxMerge(top) AS best FROM ${t}_t
      WHERE (${k}, bucket_ms) IN (SELECT ${k}, bucket_ms FROM (${winnersSql(q, r, k)}) WHERE tier = '${t}') AND ${kindWhere(q, r.src, r.need.kind, r.need.filter).join(" AND ")} GROUP BY ${k}, bucket_ms`;
    return `SELECT ${k}, r AS top_rank, best AS top FROM (${tables.map(one).join(" UNION ALL ")}) ORDER BY r DESC, l DESC LIMIT 1 BY ${k}`;
  });

/** Per key, the trace ids of its newest buckets, newest first. */
const idRows = (r: Read) =>
  runText(r, (q, k) => {
    const text = `arrayStringConcat(arrayMap(x -> x.2, groupArraySortedMerge(${IDS_MAX})(ids)), ' ')`;
    const buckets = union(r.segs, (s) => `SELECT ${k}, max(last_ms) AS l, ${text} AS list FROM ${s.tier.table}_t WHERE ${extraWhere(q, r, s)} GROUP BY ${k}, bucket_ms HAVING sum(n) > 0.5 AND list <> ''`);
    return `SELECT ${k}, l, list FROM (${buckets}) ORDER BY l DESC LIMIT ${IDS_BUCKETS} BY ${k}`;
  });

function fillExtras(r: Read, rows: GroupRows["rows"], hists: readonly Row[], tops: readonly Row[], ids: readonly Row[]): void {
  const { src, need } = r;
  const byKey = new Map(rows.map((x) => [x.key, x.agg]));
  const of = (x: Row) => byKey.get(shownKey(src, need.kind, x));
  for (const x of hists) {
    const hist = of(x)?.hist;
    if (hist) for (const [bin, cnt] of pairsOf(x.h)) hist[num(bin)] = num(cnt);
  }
  for (const x of tops) {
    const a = of(x);
    if (!a) continue;
    a.top = shownTop(src, need.kind, x, parseTop(x.top));
    a.topRank = a.top === null ? 0 : num(x.top_rank);
  }
  for (const x of ids) {
    const a = of(x);
    if (a) a.ids = [...new Set([...a.ids, ...idsOfText(String(x.list))])].slice(0, KIND_SPEC[need.kind].ids);
  }
}

/** Groups of one kind over a window, from the tier segments that cover it. */
export async function groupsCh(src: SqlSource, need: GroupNeed, w: TimeWindow, now: number, retentionMs: number): Promise<GroupRows> {
  const spec = KIND_SPEC[need.kind];
  const segs = planTotals(w, now, retentionMs);
  if (!segs.length) return { rows: [], total: 0 };
  if (need.order?.limit === 0) return { rows: [], total: await countGroups(src, need, segs) };
  const paged = !!need.having || (!!need.order && Number.isFinite(need.order.limit));
  const r: Read = { src, need, segs, paged };
  const none: Row[] = [];
  const [found, hists, tops, ids] = await Promise.all([
    runText(r, (q) => totalsSql(q, src, need, segs, true)),
    need.hist && spec.hist ? histRows(r) : none,
    need.top && spec.top ? topRows(r) : none,
    need.ids && spec.ids > 0 ? idRows(r) : none,
  ]);
  const rounded = segs.some((s) => s.weight < 1);
  const rows = found.map((x) => ({ key: shownKey(src, need.kind, x), agg: groupAgg(x, spec, need, rounded) }));
  if (!need.order) rows.sort(byKeyOrder);
  fillExtras(r, rows, hists, tops, ids);
  return { rows, total: found.length ? num(found[0]!.total) : need.order?.offset ? await countGroups(src, need, segs) : 0 };
}
