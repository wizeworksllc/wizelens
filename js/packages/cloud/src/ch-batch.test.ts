import { describe, expect, it } from "vitest";
import { batchedRunner, batchSql, MAX_CALLS, splitRows } from "./telemetry/ch/batch.js";
import type { ChClient } from "./telemetry/ch/http.js";

/** A client that records each call and answers with `answer`. */
function fakeClient(answer: (sql: string, params: readonly unknown[]) => unknown[]): ChClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    database: "wizelens",
    query: async <T,>(sql: string, params: readonly unknown[] = []) => (calls.push(sql), answer(sql, params) as T[]),
    command: async () => {},
    insert: async () => {},
    ping: async () => true,
  };
}

describe("batched ClickHouse reads", () => {
  it("moves each read's placeholders past the ones before it", () => {
    const { sql, params } = batchSql([
      { sql: "SELECT key FROM a WHERE kind = {p1:String} AND n > {p2:Float64}", params: ["ins", 0.5] },
      { sql: "SELECT key FROM a WHERE kind = {p1:String}", params: ["pv"] },
    ]);
    expect(sql).toContain("FROM (SELECT key FROM a WHERE kind = {p1:String} AND n > {p2:Float64})");
    expect(sql).toContain("SELECT 1 AS q, rowNumberInAllBlocks() AS i, formatRowNoNewline('JSONEachRow', *) AS r FROM (SELECT key FROM a WHERE kind = {p3:String})");
    expect(params).toEqual(["ins", 0.5, "pv"]);
  });

  it("gives each read its rows in its own order", () => {
    const rows = [{ q: 1, i: 1, r: '{"k":"b"}' }, { q: 0, i: 0, r: '{"k":"x"}' }, { q: 1, i: 0, r: '{"k":"a"}' }];
    expect(splitRows(rows, 3)).toEqual([[{ k: "x" }], [{ k: "a" }, { k: "b" }], []]);
  });

  it("gives every read its own rows, batched or alone", async () => {
    // Each read is "SELECT <v> AS n"; a batch answers one row per read, as ClickHouse would.
    const values = (sql: string) => [...sql.matchAll(/SELECT (\d+) AS n/g)].map((m) => Number(m[1]));
    const ch = fakeClient((sql) => (sql.includes("UNION ALL") ? values(sql).map((v, q) => ({ q, i: 0, r: JSON.stringify({ n: v }) })) : [{ n: values(sql)[0] }]));
    const run = batchedRunner(ch);
    const reads = [1, 2, 3, 4, 5, 6, 7, 8].map((v) => run.all(`SELECT ${v} AS n`, []));
    expect(await Promise.all(reads)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((v) => [{ n: v }]));
    expect(ch.calls).toHaveLength(4);
    expect(await run.all("SELECT 9 AS n", [])).toEqual([{ n: 9 }]);
  });

  it("spreads a tick over at most four calls of about the same size", async () => {
    const ch = fakeClient(() => []);
    const run = batchedRunner(ch);
    await Promise.all(Array.from({ length: 21 }, (_v, i) => run.all(`SELECT ${i}`, [])));
    expect(ch.calls).toHaveLength(MAX_CALLS);
    expect(ch.calls.map((sql) => sql.split(" UNION ALL ").length)).toEqual([6, 6, 6, 3]);
    ch.calls.length = 0;
    await Promise.all([run.all("SELECT 1", []), run.all("SELECT 2", [])]);
    expect(ch.calls).toHaveLength(2);
  });

  it("runs a failed batch read by read, so only the bad read fails", async () => {
    const ch = fakeClient((sql) => {
      if (sql.includes("UNION ALL") || sql.includes("bad")) throw new Error(`ClickHouse 400: ${sql.slice(0, 20)}`);
      return [{ ok: 1 }];
    });
    const run = batchedRunner(ch);
    const [good, bad] = await Promise.allSettled([run.all("SELECT 1 AS ok", []), run.all("SELECT bad", [])]);
    expect(good).toEqual({ status: "fulfilled", value: [{ ok: 1 }] });
    expect(bad.status).toBe("rejected");
  });
});
