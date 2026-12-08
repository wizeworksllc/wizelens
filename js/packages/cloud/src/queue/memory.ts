// The in-process queue: bounded, one writer per partition. Nothing survives a restart (self-hosted default).
import { busy } from "../http/shed.js";
import { deadText, giveUp, MAX_TRIES, PARTITIONS, partitionOf, retryDelayMs, waitText } from "./retry.js";
import type { Handler, IngestMessage, IngestQueue, PutResult, QueueStats } from "./types.js";

type Item = { m: IngestMessage; size: number };
type Part = { items: Item[]; running: boolean };

export interface MemoryQueueOptions {
  /** Most JSON bytes waiting. Past it, put answers 503. */
  maxBytes: number;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());

export class MemoryQueue implements IngestQueue {
  readonly kind = "memory";
  readonly #parts: Part[] = Array.from({ length: PARTITIONS }, () => ({ items: [], running: false }));
  readonly #o: MemoryQueueOptions;
  #bytes = 0;
  #dead = 0;
  #handle: Handler | undefined;
  #closed = false;
  #idle: (() => void)[] = [];

  constructor(o: MemoryQueueOptions) {
    this.#o = o;
  }

  async put(m: IngestMessage): Promise<PutResult> {
    if (this.#closed) throw busy("WizeLens is restarting.");
    const size = JSON.stringify(m.write).length;
    // One batch larger than the cap still goes in when nothing waits.
    if (this.#bytes > 0 && this.#bytes + size > this.#o.maxBytes) throw busy("The ingest queue is full.");
    const i = partitionOf(m);
    this.#parts[i]!.items.push({ m, size });
    this.#bytes += size;
    this.#pump(i);
    return "queued";
  }

  consume(handle: Handler): void {
    this.#handle = handle;
    this.#parts.forEach((_, i) => this.#pump(i));
  }

  async stats(now: number): Promise<QueueStats> {
    const firsts = this.#parts.map((p) => p.items[0]?.m.acceptedMs).filter((t): t is number => t !== undefined);
    const messages = this.#parts.reduce((n, p) => n + p.items.length, 0);
    return { messages, bytes: this.#bytes, oldestAgeMs: firsts.length ? now - Math.min(...firsts) : 0, dead: this.#dead };
  }

  /** Resolves once nothing waits and nothing is being written. */
  idle(): Promise<void> {
    if (this.#parts.every((p) => !p.running && p.items.length === 0)) return Promise.resolve();
    return new Promise((r) => this.#idle.push(r));
  }

  async close(drainMs = 10_000): Promise<void> {
    await Promise.race([this.idle(), wait(drainMs)]);
    this.#closed = true;
  }

  #pump(i: number): void {
    const p = this.#parts[i]!;
    if (p.running || !this.#handle || p.items.length === 0) return;
    p.running = true;
    void this.#drain(p).finally(() => {
      p.running = false;
      if (p.items.length > 0 && !this.#closed) return this.#pump(i);
      if (this.#parts.every((q) => !q.running && q.items.length === 0)) this.#idle.splice(0).forEach((r) => r());
    });
  }

  async #drain(p: Part): Promise<void> {
    while (p.items.length > 0 && !this.#closed) {
      const item = p.items[0]!;
      await this.#deliver(item.m);
      p.items.shift();
      this.#bytes -= item.size;
    }
  }

  /** Write one message; on a failure wait and try again, holding its partition so its series stay in order. */
  async #deliver(m: IngestMessage): Promise<void> {
    for (let tries = 1; ; tries++) {
      try {
        return await this.#handle!(m);
      } catch (err) {
        if (giveUp(err, tries) || this.#closed) {
          this.#dead++;
          return (this.#o.log ?? console.error)(deadText(m, err));
        }
        if (tries === MAX_TRIES) (this.#o.log ?? console.error)(waitText(m, err));
        await (this.#o.sleep ?? wait)(retryDelayMs(tries));
      }
    }
  }
}
