// Each key's best example on ClickHouse, in two steps: the winning bucket from the small columns, then that bucket's example only.
import type { GroupNeed } from "../needs.js";
import type { Segment } from "../window.js";
import { msLit, num, type SqlSource, SqlText } from "./dialect.js";
import { keyCols, keyIn, shownKey } from "./rollup-keys.js";
import { kindWhere } from "./rollup-where.js";
import { NONE_LOW } from "./write-sql.js";

type Row = Record<string, unknown>;

/** A bucket without an example has the lowest rank, so the rank alone says which buckets have one. */
function winnersSql(q: SqlText, src: SqlSource, need: GroupNeed, segs: readonly Segment[], keys: string[] | null): string {
  const k = keyCols(src, need.kind);
  const branches = segs.map((s) => {
    const where = [...kindWhere(q, src, need.kind, need.filter), ...(keys ? [keyIn(q, src, need.kind, keys)] : []), `bucket_ms >= ${msLit(q.d, s.from)}`, `bucket_ms < ${msLit(q.d, s.to)}`];
    const r = "max(top_rank)";
    return `SELECT ${k}, '${s.tier.table}' AS tier, bucket_ms, ${r} AS r, max(last_ms) AS l FROM ${s.tier.table}_t WHERE ${where.join(" AND ")}
      GROUP BY ${k}, bucket_ms HAVING sum(n) > 0.5 AND ${r} > ${NONE_LOW}`;
  });
  const ranked = `SELECT ${k}, tier, bucket_ms, r, l, ROW_NUMBER() OVER (PARTITION BY ${k} ORDER BY r DESC, l DESC) AS rn FROM (${branches.join(" UNION ALL ")}) s`;
  return `SELECT ${k}, tier, bucket_ms, r, l FROM (${ranked}) t WHERE rn = 1`;
}

/** The examples of the winning buckets of one tier table, by shown key and bucket. */
async function examplesOf(src: SqlSource, need: GroupNeed, table: string, wins: readonly Row[]): Promise<Map<string, unknown>> {
  const q = new SqlText(src.d);
  const k = keyCols(src, need.kind);
  const shown = [...new Set(wins.map((w) => shownKey(src, need.kind, w)))];
  const buckets = [...new Set(wins.map((w) => num(w.bucket_ms)))];
  const where = [...kindWhere(q, src, need.kind, need.filter), keyIn(q, src, need.kind, shown), `bucket_ms IN ${q.p(buckets)}`];
  const sql = `SELECT ${k}, bucket_ms, argMaxMerge(top) AS top FROM ${table}_t WHERE ${where.join(" AND ")} GROUP BY ${k}, bucket_ms`;
  const out = new Map<string, unknown>();
  for (const r of await src.run.all(sql, q.params)) out.set(`${shownKey(src, need.kind, r)} ${num(r.bucket_ms)}`, r.top);
  return out;
}

/** Rows shaped like the FINAL read's (key columns, top, top_rank, last_ms), one per key, reading `top` only where it wins. */
export async function chTopRows(src: SqlSource, need: GroupNeed, segs: readonly Segment[], keys: string[] | null): Promise<Row[]> {
  const q = new SqlText(src.d);
  const wins = await src.run.all(winnersSql(q, src, need, segs, keys), q.params);
  const byTable = new Map<string, Row[]>();
  for (const w of wins) byTable.set(String(w.tier), [...(byTable.get(String(w.tier)) ?? []), w]);
  const examples = new Map<string, unknown>();
  for (const [table, list] of byTable) for (const [id, top] of await examplesOf(src, need, table, list)) examples.set(`${table} ${id}`, top);
  return wins.map((w) => ({ ...w, top: examples.get(`${String(w.tier)} ${shownKey(src, need.kind, w)} ${num(w.bucket_ms)}`) ?? null, top_rank: w.r, last_ms: w.l }));
}
