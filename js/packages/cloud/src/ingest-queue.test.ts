import { afterEach, describe, expect, it } from "vitest";
import type { MemoryQueue } from "./queue/memory.js";
import type { Cloud } from "./server.js";
import { setupOwner, startCloud } from "./test/cloud.js";

let cloud: Cloud;
afterEach(async () => {
  await cloud?.close();
  cloud = undefined!;
});

const batch = JSON.stringify({ sender: { service: "shop", environment: "prod" }, spans: [], logs: [], metrics: [] });

/** A cloud with the memory queue, whose telemetry writes wait until `release()`. */
async function queuedCloud() {
  let url: string;
  ({ cloud, url } = await startCloud({ queue: "memory", queueMaxMb: 0 }));
  const { owner, orgId, projectId } = await setupOwner(cloud, url);
  const token = (await owner.call<{ token: string }>("POST", `api/orgs/${orgId}/keys`, { kind: "ingest", projectIds: [projectId] })).body.token;
  const written: (string | null | undefined)[] = [];
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const write = cloud.app.telemetry.write.bind(cloud.app.telemetry);
  cloud.app.telemetry.write = async (p, w, now, o) => (await gate, written.push(o?.batchId), write(p, w, now, o));
  const send = (key: string) => fetch(`${url}/_wizelens/api/ingest`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": key }, body: batch });
  return { send, written, release, queue: cloud.app.queue as MemoryQueue };
}

describe("ingest through the memory queue", () => {
  it("answers 202 before the write, then writes the batch with its Idempotency-Key", async () => {
    const { send, written, release, queue } = await queuedCloud();
    expect((await send("k1")).status).toBe(202);
    expect(written).toEqual([]);
    release();
    await queue.idle();
    expect(written).toEqual(["k1"]);
  });

  it("answers 503 with Retry-After when the queue is full, and the sender keeps the batch", async () => {
    const { send, release, queue } = await queuedCloud();
    expect((await send("k1")).status).toBe(202);
    const full = await send("k2");
    expect(full.status).toBe(503);
    expect(full.headers.get("retry-after")).toBe("5");
    release();
    await queue.idle();
    expect((await send("k2")).status).toBe(202);
  });
});
