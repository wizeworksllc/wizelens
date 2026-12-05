import { InlineQueue } from "./inline.js";
import { openJetStream } from "./jetstream.js";
import { MemoryQueue } from "./memory.js";
import type { IngestQueue } from "./types.js";

export type { Handler, IngestMessage, IngestQueue, PutResult, QueueStats } from "./types.js";

const MB = 1024 * 1024;

/** The queue the config names: "memory" (default, 64 MB), "inline" (no queue), or a nats:// address (JetStream, 6 GB). */
export async function openQueue(queue: string, maxMb: number | undefined): Promise<IngestQueue> {
  if (queue === "inline") return new InlineQueue();
  if (queue === "memory") return new MemoryQueue({ maxBytes: (maxMb ?? 64) * MB });
  if (/^nats:\/\//.test(queue)) return openJetStream(queue, { maxBytes: (maxMb ?? 6144) * MB });
  throw new Error(`--queue: "${queue.replace(/\/\/[^@/]*@/, "//***@")}" is not memory, inline, or a nats:// address.`);
}
