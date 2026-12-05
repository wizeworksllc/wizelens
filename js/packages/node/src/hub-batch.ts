// One batch to the hub: built once, then sent with the same Idempotency-Key until the hub takes it, so a resend counts once.
import { randomUUID } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { HubLog, HubRemote, HubSender, IngestBatch, MetricPoint, Span } from "@wizeworks/lens-core/internal";

/** Most bytes of one batch before gzip: small batches finish well inside the timeout. */
export const MAX_BATCH_BYTES = 1_000_000;
/** Most items of each kind in one batch. */
export const MAX_ITEMS = 1000;
/** Longest wait a Retry-After may ask for. A plan limit asks for an hour. */
const MAX_RETRY_AFTER_S = 3600;

/** What waits to be sent, oldest first. */
export interface Queues {
  spans: Span[];
  logs: HubLog[];
  remotes: HubRemote[];
  metrics: MetricPoint[];
}

/** A batch in flight: its key, its gzip body, its items (to put back if it is split), and how many times it timed out. */
export interface PendingBatch {
  key: string;
  body: Buffer;
  items: Queues;
  timeouts: number;
}

export const countOf = (q: Queues): number => q.spans.length + q.logs.length + q.remotes.length + q.metrics.length;

const take = (q: Queues, n: number): Queues => ({ spans: q.spans.slice(0, n), logs: q.logs.slice(0, n), remotes: q.remotes.slice(0, n), metrics: q.metrics.slice(0, n) });

/** The next batch: up to `limit` items of each kind, halved until its JSON fits MAX_BATCH_BYTES. Takes them off the queues. */
export function buildBatch(q: Queues, sender: HubSender, limit: number): PendingBatch {
  let n = Math.max(1, Math.min(limit, Math.max(q.spans.length, q.logs.length, q.remotes.length, q.metrics.length)));
  for (;;) {
    const items = take(q, n);
    const json = JSON.stringify({ sender, ...items } satisfies IngestBatch);
    // One item larger than the cap still goes alone: the hub reads up to 16 MB.
    if (Buffer.byteLength(json) <= MAX_BATCH_BYTES || n === 1) {
      for (const k of ["spans", "logs", "remotes", "metrics"] as const) q[k].splice(0, items[k].length);
      return { key: randomUUID(), body: gzipSync(json), items, timeouts: 0 };
    }
    n = Math.ceil(n / 2);
  }
}

/** Put a batch's items back at the front of the queues, to be sent again in smaller batches with new keys. */
export function putBack(q: Queues, b: PendingBatch): void {
  q.spans.unshift(...b.items.spans);
  q.logs.unshift(...b.items.logs);
  q.remotes.unshift(...b.items.remotes);
  q.metrics.unshift(...b.items.metrics);
}

/** Seconds from a Retry-After header (seconds or an HTTP date), capped; null when absent or unreadable. */
export function retryAfterS(header: string | null, nowMs: number): number | null {
  if (!header) return null;
  const s = /^\d+$/.test(header.trim()) ? Number(header) : (Date.parse(header) - nowMs) / 1000;
  return Number.isFinite(s) ? Math.min(MAX_RETRY_AFTER_S, Math.max(0, Math.ceil(s))) : null;
}
