// Ingest load shedding: "busy, send it again later" before work piles up in memory or behind a slow write.
import type { IncomingMessage, ServerResponse } from "node:http";
import { type HubWrite, RetryLater } from "@wizeworks/lens-hub/internal";
import type { TelemetryStore } from "../telemetry/store.js";

/** Ingest calls one process works on at once. Past it, a call is turned away before its body is read. */
export const MAX_INFLIGHT = 256;
/** A batch whose metric lane has waited longer than this is turned away; the sender keeps it and retries. */
export const MAX_LANE_WAIT_MS = 2_000;
/** What a turned-away sender waits before it sends again. */
export const RETRY_AFTER_S = 5;

export const busy = (why: string): RetryLater => new RetryLater(`${why} Keep the batch and send it again in ${RETRY_AFTER_S} s.`, RETRY_AFTER_S);

/** Counts the ingest calls in progress, and turns new ones away past the cap. */
export class IngestGate {
  private n = 0;

  constructor(private readonly max = MAX_INFLIGHT) {}

  get inflight(): number {
    return this.n;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.n >= this.max) throw busy("WizeLens is taking in too much at once.");
    this.n++;
    try {
      return await work();
    } finally {
      this.n--;
    }
  }
}

/** Aborts when the sender hangs up before its answer. Its add-on sends the batch again, so this copy need not be written. */
export function senderGone(res: ServerResponse): AbortSignal {
  const ac = new AbortController();
  res.once("close", () => !res.writableFinished && ac.abort());
  return ac.signal;
}

/** The sender's batch id, from `Idempotency-Key`. Ignored unless it is 1 to 128 plain characters. */
export function batchIdOf(req: IncomingMessage): string | null {
  const v = req.headers["idempotency-key"];
  return typeof v === "string" && /^[\w.:-]{1,128}$/.test(v) ? v : null;
}

/** Turn the batch away when a metric lane it needs is too far behind. Nothing of it is written. */
export function shedIfBehind(store: TelemetryStore, projectId: string, w: HubWrite, now: number): void {
  const services = [...new Set((w.metrics ?? []).map((p) => p.service))];
  const wait = services.length && store.backlogMs ? store.backlogMs(projectId, w.sender.environment ?? "", services, now) : 0;
  if (wait > MAX_LANE_WAIT_MS) throw busy(`Metric writes for this service are ${Math.round(wait / 1000)} s behind.`);
}
