// Needs a NATS server with JetStream: NATS_URL=nats://127.0.0.1:4222 (CI runs one). Skipped without it.
import { randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { type JetStreamQueue, openJetStream } from "./jetstream.js";
import type { IngestMessage } from "./types.js";

const url = process.env.NATS_URL;
const queues: JetStreamQueue[] = [];
afterEach(async () => {
  await Promise.all(queues.splice(0).map((q) => q.close(1000)));
});

const open = async (maxBytes = 1e6, prefix = `t${randomUUID().slice(0, 8)}`) => {
  const q = await openJetStream(url!, { maxBytes, prefix, sleep: async () => {}, log: () => {} });
  queues.push(q);
  return { q, prefix };
};
const msg = (service: string, n: number, pad = ""): IngestMessage => ({
  projectId: "p1",
  orgId: "o1",
  batchId: `${service}-b${n}`,
  acceptedMs: Date.now(),
  write: { sender: { service }, via: "addon", spans: [], logs: [{ traceId: "t", log: { pad } } as never], remotes: [] },
});

describe.skipIf(!url)("JetStreamQueue", () => {
  it("writes each service's batches in order, once per batch id", async () => {
    const { q } = await open();
    const seen: string[] = [];
    q.consume(async (m) => void seen.push(`${m.write.sender.service}:${m.batchId}`));
    for (let n = 0; n < 3; n++) for (const s of ["api", "web"]) await q.put(msg(s, n));
    await q.put(msg("api", 2)); // a resend inside the duplicate window
    await q.idle();
    expect(seen.filter((x) => x.startsWith("api"))).toEqual(["api:api-b0", "api:api-b1", "api:api-b2"]);
    expect(seen.filter((x) => x.startsWith("web"))).toEqual(["web:web-b0", "web:web-b1", "web:web-b2"]);
  });

  it("keeps batches across a restart of the writer", async () => {
    const { q, prefix } = await open();
    await q.put(msg("api", 1));
    await q.close(1000);
    const { q: again } = await open(1e6, prefix);
    const seen: string[] = [];
    again.consume(async (m) => void seen.push(m.batchId!));
    await again.idle();
    expect(seen).toEqual(["api-b1"]);
  });

  it("answers 503 when the stream is full", async () => {
    // Room for one gzip entry of 8000 random hex characters (about 4.3 KB), not two.
    const { q } = await open(6000);
    // Random filler: gzip shrinks a repeated character to almost nothing.
    await q.put(msg("api", 1, randomBytes(4000).toString("hex")));
    await expect(q.put(msg("api", 2, randomBytes(4000).toString("hex")))).rejects.toMatchObject({ afterS: 5 });
  });

  it("moves a batch that fails every try to the dead stream, and goes on", async () => {
    const { q } = await open();
    const done: string[] = [];
    q.consume(async (m) => {
      if (m.batchId === "api-b1") throw new Error("bad row");
      done.push(m.batchId!);
    });
    await q.put(msg("api", 1));
    await q.put(msg("api", 2));
    await q.idle();
    expect(done).toEqual(["api-b2"]);
    expect((await q.stats(Date.now())).dead).toBe(1);
  });
});

describe.skipIf(!url)("JetStreamQueue unstick", () => {
  it("moves nothing on a healthy queue, waiting or written", async () => {
    const { q } = await open();
    await q.put(msg("api", 1));
    const later = Date.now() + 3_600_000;
    expect(await q.unstick(later)).toBe(0);
    q.consume(async () => {});
    await q.idle();
    expect(await q.unstick(later)).toBe(0);
  });
});
