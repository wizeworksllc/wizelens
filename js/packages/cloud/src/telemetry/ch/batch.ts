// Reads that start together go to ClickHouse as one call: one round trip and one query span, not one per kind.
import type { SqlRunner } from "@wizeworks/lens-core/internal";
import type { ChClient } from "./http.js";

type Row = Record<string, unknown>;

interface Pending {
  sql: string;
  params: readonly unknown[];
  resolve: (rows: Row[]) => void;
  reject: (err: unknown) => void;
}

/** More than this many reads in one tick go as several calls. Side-by-side calls are faster (4x4: 170 ms, 1x16: 300 ms) but a page of three models then makes 13 calls, which reads as N+1 and database wait. */
export const MAX_BATCH = 16;

/** Each read's own `{pN:Type}` placeholders, moved past the reads before it. */
const shift = (sql: string, by: number) => (by ? sql.replace(/\{p(\d+):/g, (_m, n: string) => `{p${Number(n) + by}:`) : sql);

/** One SELECT for several: each read's rows as JSON text, tagged with the read and the row's place in it. */
export function batchSql(reads: readonly { sql: string; params: readonly unknown[] }[]): { sql: string; params: unknown[] } {
  const params: unknown[] = [];
  const parts = reads.map((r, q) => {
    const text = shift(r.sql, params.length);
    params.push(...r.params);
    return `SELECT ${q} AS q, rowNumberInAllBlocks() AS i, formatRowNoNewline('JSONEachRow', *) AS r FROM (${text})`;
  });
  return { sql: parts.join(" UNION ALL "), params };
}

/** The rows of each read, in its own order. */
export function splitRows(rows: readonly { q: unknown; i: unknown; r: unknown }[], count: number): Row[][] {
  const out: { i: number; row: Row }[][] = Array.from({ length: count }, () => []);
  for (const x of rows) out[Number(x.q)]?.push({ i: Number(x.i), row: JSON.parse(String(x.r)) as Row });
  return out.map((list) => list.sort((a, b) => a.i - b.i).map((x) => x.row));
}

async function runOne(ch: ChClient, p: Pending): Promise<void> {
  try {
    p.resolve(await ch.query<Row>(p.sql, p.params));
  } catch (err) {
    p.reject(err);
  }
}

/** A failed batch runs its reads one by one, so each gets its own answer or its own error. */
async function flush(ch: ChClient, batch: Pending[]): Promise<void> {
  if (batch.length === 1) return runOne(ch, batch[0]!);
  const { sql, params } = batchSql(batch);
  try {
    const parts = splitRows(await ch.query<{ q: unknown; i: unknown; r: unknown }>(sql, params), batch.length);
    batch.forEach((p, n) => p.resolve(parts[n]!));
  } catch {
    await Promise.all(batch.map((p) => runOne(ch, p)));
  }
}

/** A runner for one page: the reads it starts in the same tick are sent together. */
export function batchedRunner(ch: ChClient): SqlRunner {
  let waiting: Pending[] = [];
  const send = () => {
    const all = waiting;
    waiting = [];
    for (let i = 0; i < all.length; i += MAX_BATCH) void flush(ch, all.slice(i, i + MAX_BATCH));
  };
  return {
    all: (sql, params) =>
      new Promise<Row[]>((resolve, reject) => {
        if (waiting.push({ sql, params, resolve, reject }) === 1) setImmediate(send);
      }),
  };
}
