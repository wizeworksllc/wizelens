import { describe, expect, it } from "vitest";
import type { GroupNeed, SeriesNeed } from "../needs.js";
import { CH_DIALECT, type SqlSource } from "./dialect.js";
import { groupsCh, seriesCh } from "./rollup-ch.js";

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const LONG = (i: number) => `SELECT * FROM orders WHERE id = ${i} AND note = '${"x".repeat(2000)}'`;

function source(answer: (sql: string) => Record<string, unknown>[]) {
  const calls: { sql: string; params: readonly unknown[] }[] = [];
  const src: SqlSource = { d: CH_DIALECT, scope: { org: "o", projects: ["p"] }, run: { all: async (sql, params) => (calls.push({ sql, params }), answer(sql)) } };
  return { src, calls };
}

describe("groupsCh", () => {
  it("starts all its reads together and never sends the keys it found: thousands of SQL texts pass ClickHouse's field limit", async () => {
    const totals = Array.from({ length: 500 }, (_, i) => ({ key: LONG(i), n: 1, total: 9000, first_ms: 1, last_ms: 2 }));
    const { src, calls } = source((sql) => (sql.includes("argMaxMerge(top)") ? [{ key: LONG(3), top: '{"sql":"x"}', top_rank: 5 }] : sql.includes("groupArray((bin") ? [{ key: LONG(3), h: [[7, 2]] }] : totals));
    const need: GroupNeed = { type: "groups", id: "g", kind: "db.q", window: "cur", top: true, hist: true, order: { by: "n", desc: true, limit: 500 } };
    const reading = groupsCh(src, need, { from: NOW - HOUR, to: NOW }, NOW, 30 * 24 * HOUR);
    expect(calls).toHaveLength(3);
    const got = await reading;
    expect(Math.max(...calls.flatMap((c) => c.params.map((p) => JSON.stringify(p).length)))).toBeLessThan(1000);
    expect(got.total).toBe(9000);
    expect(got.rows.find((r) => r.key === LONG(3))!.agg).toMatchObject({ top: { sql: "x" }, hist: { 7: 2 } });
  });

  it("asks for the count alone when no group is wanted", async () => {
    const { src, calls } = source(() => [{ total: 42 }]);
    const got = await groupsCh(src, { type: "groups", id: "g", kind: "err.e", window: "cur", order: { by: "n", desc: true, limit: 0 } }, { from: NOW - HOUR, to: NOW }, NOW, 30 * 24 * HOUR);
    expect(got).toEqual({ rows: [], total: 42 });
    expect(calls).toHaveLength(1);
  });
});

describe("seriesCh", () => {
  it("reads one row per key, with its buckets inside", async () => {
    const { src, calls } = source((sql) => (sql.includes("bin") ? [{ key: "api", v: [[1, 30, 2]] }] : [{ key: "api", v: [[1, 2, 1, 40, 0]] }]));
    const need: SeriesNeed = { type: "series", id: "s", kind: "svc", window: "cur", buckets: 24, split: true, hist: true };
    const { byKey } = await seriesCh(src, need, { from: NOW - HOUR, to: NOW }, NOW, 30 * 24 * HOUR);
    expect(calls).toHaveLength(2);
    expect(byKey.api).toHaveLength(24);
    expect(byKey.api![1]).toMatchObject({ n: 2, err: 1, sum: 40, hist: { 30: 2 } });
    expect(byKey.api![0]!.n).toBe(0);
  });
});
