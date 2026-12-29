import { describe, expect, it } from "vitest";
import type { GroupNeed, SeriesNeed, SeriesRows } from "../needs.js";
import { binValue, histPercentile } from "../hist.js";
import { CH_DIALECT, type SqlSource } from "./dialect.js";
import { groupsCh } from "./rollup-ch.js";
import { seriesCh } from "./series-ch.js";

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

  it("names each segment a few times only: ClickHouse plans every copy, and planning took most of a read's time", async () => {
    const { src, calls } = source(() => []);
    const need: GroupNeed = { type: "groups", id: "g", kind: "sec", window: "cur", top: true, ids: true, order: { by: "lastMs", desc: true, limit: 15 } };
    await groupsCh(src, need, { from: NOW - 24 * HOUR - 1234, to: NOW }, NOW, 30 * 24 * HOUR);
    const reads = calls.map((c) => c.sql.split(" FROM rollup_").length - 1);
    const segments = reads[0]!;
    expect(segments).toBeGreaterThan(1);
    for (const n of reads) expect(n).toBeLessThanOrEqual(3 * segments);
  });

  it("asks for the count alone when no group is wanted", async () => {
    const { src, calls } = source(() => [{ total: 42 }]);
    const got = await groupsCh(src, { type: "groups", id: "g", kind: "err.e", window: "cur", order: { by: "n", desc: true, limit: 0 } }, { from: NOW - HOUR, to: NOW }, NOW, 30 * 24 * HOUR);
    expect(got).toEqual({ rows: [], total: 42 });
    expect(calls).toHaveLength(1);
  });
});

describe("seriesCh", () => {
  it("lets the database leave out quiet keys and pick the p95 bin: thousands of endpoints ran the server out of memory", async () => {
    const window = { from: NOW - HOUR, to: NOW };
    // [bucket, bin, n, err, sum, counters]: bucket 2 has no durations.
    const { src, calls } = source(() => [{ win: 0, key: "api", v: [[1, 30, 12, 1, 40, 0], [2, -1, 11, 0, 0, 0]] }]);
    const need: SeriesNeed = { type: "series", id: "s", kind: "svc.ep", window: "cur", buckets: 24, split: true, hist: "p95", busy: { window, n: 10, err: 5 } };
    const [got] = await seriesCh(src, need, [window], NOW, 30 * 24 * HOUR);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.sql).toContain("HAVING sum(n * share) >= 10 OR sum(err * share) >= 5");
    expect(got!.byKey.api![1]).toMatchObject({ n: 12, err: 1, sum: 40 });
    expect(histPercentile(got!.byKey.api![1]!.hist!, 12, 95)).toBe(binValue(30));
    expect(got!.byKey.api![2]).toMatchObject({ n: 11, hist: {} });
  });

  it("reads one row per key, with its buckets inside", async () => {
    const { src, calls } = source((sql) => (sql.includes("bin") ? [{ win: 0, key: "api", v: [[1, 30, 2]] }] : [{ win: 0, key: "api", v: [[1, 2, 1, 40, 0]] }]));
    const need: SeriesNeed = { type: "series", id: "s", kind: "svc", window: "cur", buckets: 24, split: true, hist: true };
    const [{ byKey }] = (await seriesCh(src, need, [{ from: NOW - HOUR, to: NOW }], NOW, 30 * 24 * HOUR)) as [SeriesRows];
    expect(calls).toHaveLength(2);
    expect(byKey.api).toHaveLength(24);
    expect(byKey.api![1]).toMatchObject({ n: 2, err: 1, sum: 40, hist: { 30: 2 } });
    expect(byKey.api![0]!.n).toBe(0);
  });

  it("reads windows of one length together, and gives each its own rows", async () => {
    const { src, calls } = source(() => [{ win: 1, key: "api", v: [[0, 4, 0, 9]] }, { win: 0, key: "api", v: [[0, 7, 0, 9]] }]);
    const need: SeriesNeed = { type: "series", id: "s", kind: "svc", window: "cur", buckets: 24, split: true };
    const back = (h: number) => ({ from: NOW - (h + 1) * HOUR, to: NOW - h * HOUR });
    const got = await seriesCh(src, need, [back(0), back(1), { from: NOW, to: NOW }], NOW, 30 * 24 * HOUR);
    expect(calls).toHaveLength(1);
    expect(got.map((r) => r.byKey.api?.[0]?.n)).toEqual([7, 4, undefined]);
  });
});
