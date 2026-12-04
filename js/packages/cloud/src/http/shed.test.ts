import { describe, expect, it } from "vitest";
import { type HubWrite, RetryLater } from "@wizeworks/lens-hub/internal";
import type { IncomingMessage } from "node:http";
import type { TelemetryStore } from "../telemetry/store.js";
import { batchIdOf, IngestGate, MAX_LANE_WAIT_MS, shedIfBehind } from "./shed.js";

const write = (services: string[]): HubWrite =>
  ({ sender: { service: "api", environment: "prod" }, spans: [], logs: [], metrics: services.map((service) => ({ name: "m", kind: "gauge", service, attributes: {}, timeMs: 1, value: 1 })) }) as unknown as HubWrite;
const storeWaiting = (ms: number) => ({ backlogMs: () => ms }) as unknown as TelemetryStore;
const req = (key?: string) => ({ headers: key === undefined ? {} : { "idempotency-key": key } }) as IncomingMessage;

describe("ingest shedding", () => {
  it("turns a call away while the gate is full, and lets one in when a call ends", async () => {
    const gate = new IngestGate(1);
    let release!: () => void;
    const first = gate.run(() => new Promise<void>((r) => (release = r)));
    await expect(gate.run(async () => "x")).rejects.toBeInstanceOf(RetryLater);
    release();
    await first;
    await expect(gate.run(async () => "x")).resolves.toBe("x");
    expect(gate.inflight).toBe(0);
  });

  it("turns a batch away when its metric lane is too far behind", () => {
    expect(() => shedIfBehind(storeWaiting(MAX_LANE_WAIT_MS + 1), "p1", write(["api"]), 0)).toThrow(RetryLater);
    expect(() => shedIfBehind(storeWaiting(MAX_LANE_WAIT_MS), "p1", write(["api"]), 0)).not.toThrow();
  });

  it("never turns away a batch without metrics, or a store without lanes", () => {
    expect(() => shedIfBehind(storeWaiting(60_000), "p1", write([]), 0)).not.toThrow();
    expect(() => shedIfBehind({} as TelemetryStore, "p1", write(["api"]), 0)).not.toThrow();
  });

  it("takes a plain Idempotency-Key and ignores anything else", () => {
    expect(batchIdOf(req("b-1:2.x_y"))).toBe("b-1:2.x_y");
    expect(batchIdOf(req())).toBeNull();
    expect(batchIdOf(req(""))).toBeNull();
    expect(batchIdOf(req("has space"))).toBeNull();
    expect(batchIdOf(req("x".repeat(129)))).toBeNull();
  });
});
