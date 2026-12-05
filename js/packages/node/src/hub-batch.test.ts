import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IngestBatch, Span } from "@wizeworks/lens-core/internal";
import { buildBatch, MAX_BATCH_BYTES, retryAfterS } from "./hub-batch.js";
import { HubExporter } from "./hub-export.js";

const span = (spanId: string, pad = "") => ({ traceId: "a".repeat(32), spanId, attributes: pad ? { pad } : {} }) as unknown as Span;
const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Sent = { key: string; gzip: boolean; batch: IngestBatch };

/** A hub that answers each call from `answer`, and keeps what was sent. */
function hub(answer: (n: number) => Response | "timeout") {
  const sent: Sent[] = [];
  globalThis.fetch = vi.fn(async (_url: unknown, init?: RequestInit) => {
    const h = init!.headers as Record<string, string>;
    sent.push({ key: h["Idempotency-Key"]!, gzip: h["Content-Encoding"] === "gzip", batch: JSON.parse(gunzipSync(init!.body as Uint8Array).toString()) as IngestBatch });
    const a = answer(sent.length);
    if (a === "timeout") throw new DOMException("timed out", "TimeoutError");
    return a;
  }) as typeof fetch;
  return sent;
}

const exporter = (clock: { now: number }) => new HubExporter({ url: "http://hub", sender: () => ({ service: "api" }), now: () => clock.now, warn: vi.fn() });

describe("HubExporter batches", () => {
  it("resends a failed batch whole, with the same Idempotency-Key, and keeps new items for the next one", async () => {
    const sent = hub((n) => new Response(null, { status: n === 1 ? 503 : 204 }));
    const clock = { now: 0 };
    const e = exporter(clock);
    e.add({ type: "span", span: span("1".repeat(16)) });
    await e.tick();
    e.add({ type: "span", span: span("2".repeat(16)) });
    clock.now = 60_000;
    await e.tick();
    expect(sent[0]!.gzip).toBe(true);
    expect(sent[1]!.key).toBe(sent[0]!.key);
    expect(sent[1]!.batch.spans!.map((s) => s.spanId)).toEqual(["1".repeat(16)]);
    await e.tick();
    expect(sent[2]!.key).not.toBe(sent[0]!.key);
    expect(sent[2]!.batch.spans!.map((s) => s.spanId)).toEqual(["2".repeat(16)]);
  });

  it("waits as long as Retry-After asks", async () => {
    const sent = hub((n) => (n === 1 ? new Response(null, { status: 503, headers: { "Retry-After": "7" } }) : new Response(null, { status: 204 })));
    const clock = { now: 0 };
    const e = exporter(clock);
    e.add({ type: "span", span: span("1".repeat(16)) });
    await e.tick();
    clock.now = 6_900;
    await e.tick();
    expect(sent).toHaveLength(1);
    clock.now = 7_000;
    await e.tick();
    expect(sent).toHaveLength(2);
  });

  it("splits a batch that timed out twice, and sends the halves with new keys", async () => {
    const sent = hub((n) => (n <= 2 ? "timeout" : new Response(null, { status: 204 })));
    const clock = { now: 0 };
    const e = exporter(clock);
    for (let i = 0; i < 4; i++) e.add({ type: "span", span: span(String(i).repeat(16)) });
    for (let t = 1; t <= 4; t++) {
      clock.now = t * 60_000;
      await e.tick();
    }
    expect(sent.map((s) => s.batch.spans!.length)).toEqual([4, 4, 2, 2]);
    expect(new Set(sent.map((s) => s.key)).size).toBe(3);
    expect(e.queued).toBe(0);
  });

});

describe("HubExporter batch limits", () => {
  it("drops a batch the hub refuses as malformed (400), and goes on", async () => {
    hub((n) => new Response(null, { status: n === 1 ? 400 : 204 }));
    const e = exporter({ now: 0 });
    e.add({ type: "span", span: span("1".repeat(16)) });
    await e.tick();
    expect(e.queued).toBe(0);
    expect(e.dropped).toBe(1);
  });

  it("keeps each batch under the byte cap, and still sends one item larger than it alone", () => {
    const q = { spans: [span("1".repeat(16), "x".repeat(400_000)), span("2".repeat(16), "x".repeat(400_000)), span("3".repeat(16), "x".repeat(400_000))], logs: [], remotes: [], metrics: [] };
    const first = buildBatch(q, { service: "api" }, 1000);
    expect(first.items.spans).toHaveLength(2);
    expect(gunzipSync(first.body).length).toBeLessThanOrEqual(MAX_BATCH_BYTES);
    const big = { spans: [span("4".repeat(16), "x".repeat(MAX_BATCH_BYTES))], logs: [], remotes: [], metrics: [] };
    expect(buildBatch(big, { service: "api" }, 1000).items.spans).toHaveLength(1);
  });

  it("reads Retry-After as seconds or a date, capped at an hour", () => {
    expect(retryAfterS("5", 0)).toBe(5);
    expect(retryAfterS(new Date(30_000).toUTCString(), 0)).toBe(30);
    expect(retryAfterS("99999", 0)).toBe(3600);
    expect(retryAfterS(null, 0)).toBeNull();
    expect(retryAfterS("soon", 0)).toBeNull();
  });
});
