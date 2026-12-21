import { describe, expect, it } from "vitest";
import type { GroupNeed } from "../needs.js";
import { TIERS } from "../window.js";
import { CH_DIALECT, type SqlSource } from "./dialect.js";
import { chTopRows } from "./rollup-top.js";

const LONG = (i: number) => `SELECT * FROM orders WHERE id = ${i} AND note = '${"x".repeat(2000)}'`;

describe("chTopRows", () => {
  it("never sends the winning keys as one value: thousands of SQL texts pass ClickHouse's field limit", async () => {
    const calls: { sql: string; params: readonly unknown[] }[] = [];
    const wins = Array.from({ length: 500 }, (_, i) => ({ key: LONG(i), tier: TIERS[0]!.table, bucket_ms: 1000 + i, r: 5, l: 2000 }));
    const src: SqlSource = {
      d: CH_DIALECT,
      scope: { org: "o", projects: ["p"] },
      run: { all: async (sql, params) => (calls.push({ sql, params }), calls.length === 1 ? wins : [{ key: LONG(3), bucket_ms: 1003, top: "ex" }]) },
    };
    const need = { type: "groups", id: "g", kind: "db", window: "main", top: true } as unknown as GroupNeed;
    const rows = await chTopRows(src, need, [{ tier: TIERS[0]!, from: 0, to: 10_000, weight: 1 }], null);
    expect(calls).toHaveLength(2);
    const biggest = Math.max(...calls.flatMap((c) => c.params.map((p) => JSON.stringify(p).length)));
    expect(biggest).toBeLessThan(1000);
    expect(calls[1]!.sql).toContain("bucket_ms) IN (SELECT");
    expect(rows.find((r) => r.key === LONG(3))?.top).toBe("ex");
    expect(rows).toHaveLength(500);
  });
});
