import { describe, expect, it } from "vitest";
import { MemoryQueue } from "./memory.js";
import { partitionOf } from "./retry.js";
import type { IngestMessage } from "./types.js";

const msg = (service: string, n: number, pad = ""): IngestMessage => ({
  projectId: "p1",
  orgId: "o1",
  batchId: `b${n}`,
  acceptedMs: 1000 + n,
  write: { sender: { service }, via: "addon", spans: [], logs: [{ traceId: "t", log: { pad } } as never], remotes: [] },
});

describe("MemoryQueue", () => {
  it("writes each service's batches in order, after put answers", async () => {
    const q = new MemoryQueue({ maxBytes: 1e6 });
    const seen: string[] = [];
    q.consume(async (m) => void seen.push(`${m.write.sender.service}:${m.batchId}`));
    for (let n = 0; n < 3; n++) for (const s of ["api", "web"]) expect(await q.put(msg(s, n))).toBe("queued");
    await q.idle();
    expect(seen.filter((x) => x.startsWith("api"))).toEqual(["api:b0", "api:b1", "api:b2"]);
    expect(seen.filter((x) => x.startsWith("web"))).toEqual(["web:b0", "web:b1", "web:b2"]);
  });

  it("puts one service always on one partition", () => {
    expect(partitionOf(msg("api", 1))).toBe(partitionOf(msg("api", 2)));
  });

  it("answers 503 (RetryLater) when full, and lets one large batch in when empty", async () => {
    const q = new MemoryQueue({ maxBytes: 300 });
    await q.put(msg("api", 1, "x".repeat(500)));
    await expect(q.put(msg("api", 2))).rejects.toMatchObject({ afterS: 5 });
    expect((await q.stats(2001)).messages).toBe(1);
    expect((await q.stats(2001)).oldestAgeMs).toBe(1000);
  });

});

describe("MemoryQueue failures", () => {
  it("tries a failed write again with backoff, then gives it up and goes on", async () => {
    const waits: number[] = [];
    const lines: string[] = [];
    const q = new MemoryQueue({ maxBytes: 1e6, sleep: async (ms) => void waits.push(ms), log: (l) => void lines.push(l) });
    const done: string[] = [];
    let fails = 2;
    q.consume(async (m) => {
      if (m.batchId === "b1" && fails-- > 0) throw new Error("ClickHouse is down");
      if (m.batchId === "b2") throw new Error("bad row");
      done.push(m.batchId!);
    });
    for (const n of [1, 2, 3]) await q.put(msg("api", n));
    await q.idle();
    expect(done).toEqual(["b1", "b3"]);
    expect(waits).toEqual([1000, 2000, 1000, 2000, 4000, 8000]);
    expect((await q.stats(0)).dead).toBe(1);
    expect(lines[0]).toContain("after 5 tries: bad row");
  });

  it("never gives up a batch while the store is away, and writes it once it is back", async () => {
    const waits: number[] = [];
    const lines: string[] = [];
    const q = new MemoryQueue({ maxBytes: 1e6, sleep: async (ms) => void waits.push(ms), log: (l) => void lines.push(l) });
    let fails = 8;
    const done: string[] = [];
    q.consume(async (m) => {
      if (fails-- > 0) throw new TypeError("fetch failed");
      done.push(m.batchId!);
    });
    await q.put(msg("api", 1));
    await q.idle();
    expect(done).toEqual(["b1"]);
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
    expect((await q.stats(0)).dead).toBe(0);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("the store is away");
  });

  it("writes what waits before it closes", async () => {
    const q = new MemoryQueue({ maxBytes: 1e6 });
    const done: string[] = [];
    await q.put(msg("api", 1));
    q.consume(async (m) => void (await new Promise((r) => setTimeout(r, 20)), done.push(m.batchId!)));
    await q.close();
    expect(done).toEqual(["b1"]);
    await expect(q.put(msg("api", 2))).rejects.toMatchObject({ afterS: 5 });
  });
});
