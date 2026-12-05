import { describe, expect, it } from "vitest";
import { resolveConfig } from "./config.js";
import { roleOf } from "./roles.js";

describe("cloud roles", () => {
  it("reads all, web, and worker, and refuses anything else", () => {
    expect([roleOf(undefined), roleOf("web"), roleOf("worker")]).toEqual([undefined, "web", "worker"]);
    expect(() => roleOf("api")).toThrow(/not all, web, or worker/);
  });

  it("splits only with Postgres and NATS, and a web pod never settles", () => {
    const ok = { database: "postgres://x/y", queue: "nats://u:p@nats:4222" };
    expect(() => resolveConfig({ role: "web", database: "memory", queue: ok.queue })).toThrow(/postgres/);
    expect(() => resolveConfig({ role: "worker", database: ok.database, queue: "memory" })).toThrow(/nats/);
    expect(resolveConfig({ role: "web", ...ok, settleWorkers: 2 }).settleWorkers).toBe(0);
    expect(resolveConfig({ role: "worker", ...ok, settleWorkers: 2 }).settleWorkers).toBe(2);
    expect(resolveConfig({}).role).toBe("all");
  });
});
