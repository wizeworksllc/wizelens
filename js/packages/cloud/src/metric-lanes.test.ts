import { describe, expect, it } from "vitest";
import type { MetricPoint } from "@wizeworks/lens-core/internal";
import type { ChClient } from "./telemetry/ch/http.js";
import { MetricWriter } from "./telemetry/ch/metrics.js";

const point = (service: string): MetricPoint => ({ name: "process.cpu.utilization", kind: "gauge", unit: "1", service, attributes: {}, timeMs: 1000, value: 0.5 }) as MetricPoint;
const owner = { id: "p1", org: "o1" };

/** A ClickHouse whose every query waits until `open()`, and counts how many run at once. */
function slowCh() {
  let gate!: () => void;
  let opened = new Promise<void>((r) => (gate = r));
  const state = { running: 0, most: 0, calls: 0 };
  const call = async () => {
    state.calls++;
    state.running++;
    state.most = Math.max(state.most, state.running);
    await opened;
    state.running--;
  };
  const ch = {
    database: "t",
    query: async () => (await call(), []),
    command: async () => undefined,
    insert: async () => call(),
    ping: async () => true,
  } as unknown as ChClient;
  return { ch, state, open: () => gate(), close: () => (opened = new Promise<void>((r) => (gate = r))) };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("MetricWriter lanes", () => {
  it("writes two services side by side", async () => {
    const c = slowCh();
    const w = new MetricWriter(c.ch);
    const a = w.write(owner, "prod", [point("api")], 1000, 1);
    const b = w.write(owner, "prod", [point("web")], 1000, 1);
    await tick();
    expect(c.state.running).toBe(2);
    c.open();
    await Promise.all([a, b]);
    expect(w.busyLanes).toBe(0);
  });

  it("keeps one service in order: the second write starts after the first ends", async () => {
    const c = slowCh();
    const w = new MetricWriter(c.ch);
    const a = w.write(owner, "prod", [point("api")], 1000, 1);
    const b = w.write(owner, "prod", [point("api")], 1000, 1);
    await tick();
    expect(c.state.running).toBe(1);
    c.open();
    await Promise.all([a, b]);
    expect(c.state.most).toBe(1);
  });

  it("splits one batch of many services into their lanes", async () => {
    const c = slowCh();
    const w = new MetricWriter(c.ch);
    const run = w.write(owner, "prod", [point("api"), point("web"), point("api")], 1000, 1);
    await tick();
    expect(c.state.running).toBe(2);
    c.open();
    await run;
  });

  it("a failed write does not block its lane", async () => {
    const c = slowCh();
    let fail = true;
    const ch = { ...c.ch, query: async () => (fail ? ((fail = false), Promise.reject(new Error("down"))) : []) } as ChClient;
    const w = new MetricWriter(ch);
    c.open();
    await expect(w.write(owner, "prod", [point("api")], 1000, 1)).rejects.toThrow("down");
    await expect(w.write(owner, "prod", [point("api")], 1000, 1)).resolves.toBeUndefined();
    expect(w.busyLanes).toBe(0);
  });
});
