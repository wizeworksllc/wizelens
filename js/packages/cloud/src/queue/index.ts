import { InlineQueue } from "./inline.js";
import { MemoryQueue } from "./memory.js";
import type { IngestQueue } from "./types.js";

export type { Handler, IngestMessage, IngestQueue, PutResult, QueueStats } from "./types.js";

/** The queue the config names: "memory" (default), "inline" (no queue), or later a nats:// address. */
export function openQueue(queue: string, maxMb: number): IngestQueue {
  if (queue === "inline") return new InlineQueue();
  if (queue === "memory") return new MemoryQueue({ maxBytes: maxMb * 1024 * 1024 });
  throw new Error(`--queue: "${queue}" is not memory, inline, or a nats:// address.`);
}
