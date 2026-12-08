// How a message that failed to write is tried again, and where it ends up.
import { createHash } from "node:crypto";
import { isOutage } from "./outage.js";
import type { IngestMessage } from "./types.js";

/** Tries of one message before it is given up (dead). An outage is never given up: see `giveUp`. */
export const MAX_TRIES = 5;
/** Partitions: one writer each, so one service's series are written in order. */
export const PARTITIONS = 8;

/** Wait before try `n + 1`: 1, 2, 4, 8, 16, then 30 s. */
export const retryDelayMs = (tries: number): number => Math.min(30_000, 1000 * 2 ** (tries - 1));

/** Give a batch up only when it failed every try and the store answered: during an outage it waits, so the queue heals itself. */
export const giveUp = (err: unknown, tries: number): boolean => tries >= MAX_TRIES && !isOutage(err);

/** Said once per batch, when an outage outlasts MAX_TRIES. */
export const waitText = (m: IngestMessage, err: unknown): string =>
  `[wizelens-cloud] ingest: the store is away; batch of project ${m.projectId} (${m.write.sender.service}) waits and tries every 30 s: ${err instanceof Error ? err.message : String(err)}`;

/** The partition of a message: the same project, environment, and service always land on one. */
export function partitionOf(m: IngestMessage, n = PARTITIONS): number {
  const s = m.write.sender;
  return createHash("sha1").update(`${m.projectId}\u0000${s.environment ?? ""}\u0000${s.service}`).digest().readUInt32BE(0) % n;
}

/** The log line for a message given up. */
export const deadText = (m: IngestMessage, err: unknown): string =>
  `[wizelens-cloud] ingest: gave up a batch of project ${m.projectId} (${m.write.sender.service}) after ${MAX_TRIES} tries: ${err instanceof Error ? err.message : String(err)}`;
