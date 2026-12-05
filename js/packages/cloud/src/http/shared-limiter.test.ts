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
