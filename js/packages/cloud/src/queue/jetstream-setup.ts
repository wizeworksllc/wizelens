// The JetStream streams and consumers the ingest queue needs. Made or updated at start, so a deploy is the migration.
import { AckPolicy, DiscardPolicy, type JetStreamManager, RetentionPolicy, StorageType, type StreamConfig } from "@nats-io/jetstream";
import { nanos } from "@nats-io/transport-node";
import { PARTITIONS } from "./retry.js";

/** Longest a message waits unacked before NATS sends it again: well past every retry of one message (15 s). */
const ACK_WAIT_MS = 60_000;
/** A resend with the same Idempotency-Key inside this window is not kept twice. */
const DUPLICATE_WINDOW_MS = 120_000;
const DEAD_MAX_BYTES = 512 * 1024 * 1024;
const DEAD_MAX_AGE_MS = 7 * 24 * 3600_000;

/** Names under one prefix ("ingest"), so tests can use their own. */
export function namesOf(prefix: string) {
  return {
    stream: prefix.toUpperCase(),
    deadStream: `${prefix.toUpperCase()}_DEAD`,
    subject: (p: number) => `${prefix}.p.${p}`,
    dead: `${prefix}.dead`,
    // Plain NATS (not stored): new data per project, for dashboards open on other pods.
    changes: `${prefix}.changes`,
    durable: (p: number) => `${prefix}-writer-${p}`,
  };
}
export type Names = ReturnType<typeof namesOf>;

/** The work stream (one subject per partition, full = refuse new) and the dead-letter stream (kept 7 days). */
export async function ensureStreams(jsm: JetStreamManager, n: Names, maxBytes: number): Promise<void> {
  const prefix = n.dead.slice(0, -".dead".length);
  await upsertStream(jsm, {
    name: n.stream,
    subjects: [`${prefix}.p.*`],
    retention: RetentionPolicy.Workqueue,
    storage: StorageType.File,
    discard: DiscardPolicy.New,
    max_bytes: maxBytes,
    duplicate_window: nanos(DUPLICATE_WINDOW_MS),
  });
  await upsertStream(jsm, { name: n.deadStream, subjects: [n.dead], retention: RetentionPolicy.Limits, storage: StorageType.File, max_bytes: DEAD_MAX_BYTES, max_age: nanos(DEAD_MAX_AGE_MS) });
  for (let p = 0; p < PARTITIONS; p++) {
    // One message in flight per partition keeps each service's writes in order.
    const cfg = { durable_name: n.durable(p), filter_subject: n.subject(p), ack_policy: AckPolicy.Explicit, max_ack_pending: 1, ack_wait: nanos(ACK_WAIT_MS) };
    await jsm.consumers.add(n.stream, cfg).catch(() => jsm.consumers.update(n.stream, cfg.durable_name, cfg));
  }
}

async function upsertStream(jsm: JetStreamManager, cfg: Partial<StreamConfig> & { name: string }): Promise<void> {
  await jsm.streams.add(cfg).catch(() => jsm.streams.update(cfg.name, cfg));
}
