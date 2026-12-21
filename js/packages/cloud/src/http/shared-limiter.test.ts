import { afterEach, describe, expect, it } from "vitest";
import { type Db, openDb } from "../db/db.js";
import { migrate } from "../db/migrate.js";
import { pruneRateCounts, SharedRateLimiter } from "./shared-limiter.js";

let db: Db | undefined;
afterEach(async () => {
  await db?.close();
  db = undefined;
});

describe("SharedRateLimiter", () => {
  it("shares one limit between pods once they sync", async () => {
    db = await openDb("memory");
    await migrate(db);
    const clock = { now: 60_000 };
    const [a, b] = [0, 1].map(() => new SharedRateLimiter(db!, "ingest", 5, 60_000, () => clock.now));
    const take = (l: SharedRateLimiter, n: number) => Array.from({ length: n }, () => l.take("k1"));
    expect(take(a!, 3)).toEqual([true, true, true]);
    await a!.sync();
    // Pod b has not heard of a's calls yet: a burst passes by what a took since its last sync.
    expect(take(b!, 3)).toEqual([true, true, true]);
    await b!.sync();
    await a!.sync();
    expect([a!.take("k1"), b!.take("k1")]).toEqual([false, false]);
    // Another key has its own count.
    expect(a!.take("k2")).toBe(true);
    clock.now = 120_000;
    expect(a!.take("k1")).toBe(true);
  });

  it("locks the rows in the same order on every pod, whatever order the keys came in", async () => {
    const seen: unknown[] = [];
    const fake = { query: async (_sql: string, params: unknown[] = []) => (seen.push(params[0]), []) } as unknown as Db;
    for (const keys of [["b", "c", "a"], ["c", "a", "b"]]) {
      const l = new SharedRateLimiter(fake, "ingest", 5, 60_000, () => 0);
      keys.forEach((k) => l.take(k));
      await l.sync();
    }
    expect(seen).toEqual([["ingest:a", "ingest:b", "ingest:c"], ["ingest:a", "ingest:b", "ingest:c"]]);
  });

  it("prunes windows older than an hour", async () => {
    db = await openDb("memory");
    await migrate(db);
    const l = new SharedRateLimiter(db, "ingest", 5, 60_000, () => 0);
    l.take("k1");
    await l.sync();
    await pruneRateCounts(db, 3_700_000);
    expect(await db.query("SELECT * FROM rate_counts")).toEqual([]);
  });
});
