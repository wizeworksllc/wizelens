import type { Handler, IngestMessage, IngestQueue, PutResult, QueueStats } from "./types.js";

/** No queue: the write runs inside the call, as before the queue. For tests and debugging. */
export class InlineQueue implements IngestQueue {
  readonly kind = "inline";
  #handle: Handler | undefined;

  async put(m: IngestMessage): Promise<PutResult> {
    if (!this.#handle) throw new Error("The ingest writer is not running.");
    await this.#handle(m);
    return "written";
  }

  consume(handle: Handler): void {
    this.#handle = handle;
  }

  async stats(): Promise<QueueStats> {
    return { messages: 0, bytes: 0, oldestAgeMs: 0, dead: 0 };
  }

  async close(): Promise<void> {}
}
