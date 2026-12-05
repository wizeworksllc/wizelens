// The ingest queue: accepted batches wait here for the writer, so a slow write never holds a sender's call open.
import type { HubWrite } from "@wizeworks/lens-hub/internal";

/** One accepted batch: one project and one sender, already parsed, scoped, and redacted. */
export interface IngestMessage {
  projectId: string;
  orgId: string;
  /** The sender's Idempotency-Key (one per OTLP resource): a resend or redelivery is written once. */
  batchId: string | null;
  acceptedMs: number;
  write: HubWrite;
}

/** Writes one message. A throw means "try again later". */
export type Handler = (m: IngestMessage) => Promise<void>;

export interface QueueStats {
  messages: number;
  bytes: number;
  /** Age of the oldest waiting message; 0 when none waits. */
  oldestAgeMs: number;
  /** Messages given up after every try, since the process started (memory) or kept (JetStream). */
  dead: number;
}

/** "written": the handler already ran (inline). "queued": it runs later, after the answer. */
export type PutResult = "written" | "queued";

export interface IngestQueue {
  readonly kind: "inline" | "memory" | "jetstream";
  /** Keep one message. Throws RetryLater (503) when the queue is full. */
  put(m: IngestMessage): Promise<PutResult>;
  /** Run `handle` for every message, in order within a partition. */
  consume(handle: Handler): void;
  stats(now: number): Promise<QueueStats>;
  /** Tell every pod a project has new data (open dashboards refresh). Split roles only. */
  announce?(projectId: string): void;
  /** Hear `announce` from other pods. */
  onAnnounce?(fn: (projectId: string) => void): void;
  /** Stop taking messages; the memory driver first writes what waits, for up to `drainMs`. */
  close(drainMs?: number): Promise<void>;
}
