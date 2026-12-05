import { describe, expect, it } from "vitest";
import type { Db } from "./db/db.js";
import { readOnce } from "./db/read-once.js";

/** A database that counts each statement it runs. */
function counting(): Db & { runs: string[] } {
  const runs: string[] = [];
  const query = async <T>(sql: string) => (runs.push(sql), [{ n: runs.length }] as T[]);
  return { runs, query, tx: async (fn) => fn({ query }), session: async (fn) => fn({ query }), exec: async () => {}, close: async () => {}, kind: "pglite", authDatabase: {} as Db["authDatabase"] };
}

describe("one request's reads", () => {
  it("runs the same SELECT once, and a different one again", async () => {
    const db = counting();
    const q = readOnce(db);
    expect(await q.query("SELECT 1 WHERE id = $1", ["a"])).toEqual(await q.query("SELECT 1 WHERE id = $1", ["a"]));
    await q.query("SELECT 1 WHERE id = $1", ["b"]);
    expect(db.runs).toHaveLength(2);
  });

  it("forgets every answer after a write", async () => {
    const db = counting();
    const q = readOnce(db);
    await q.query("SELECT 1", []);
    await q.query("UPDATE t SET x = 1", []);
    await q.query("SELECT 1", []);
    await q.tx(async () => {});
    await q.query("SELECT 1", []);
    expect(db.runs).toEqual(["SELECT 1", "UPDATE t SET x = 1", "SELECT 1", "SELECT 1"]);
  });
});
