import { describe, expect, it } from "vitest";
import type { ChClient } from "./http.js";
import { SettleQueue } from "./queue.js";

describe("settle queue", () => {
  it("counts waiting traces, optionally only those written at or before a time", () => {
    const q = new SettleQueue();
    q.touch("p", "a", "prod", 1_000);
    q.touch("p", "b", "dev", 5_000);
    q.touch("other", "c", "prod", 1_000);
    expect(q.count("p")).toBe(2);
    expect(q.count("p", "prod")).toBe(1);
    expect(q.count("p", undefined, 1_000)).toBe(1);
    expect(q.count("p", undefined, 999)).toBe(0);
  });

  it("takes ClickHouse's list in place of its own on resync, so traces another process settled stop counting", async () => {
    const q = new SettleQueue();
    q.touch("p", "frozen", "prod", 1_000);
    const rows = [{ project_id: "p", trace_id: "new", env: "prod", u: 9_000, s: 0 }];
    const ch = { query: async () => rows } as unknown as ChClient;
    await q.resync(ch, 10_000);
    expect(q.count("p")).toBe(1);
    expect(q.has("p frozen")).toBe(false);
    expect(q.has("p new")).toBe(true);
  });
});
