// The durable queue: NATS JetStream on WizeLens's own server. Batches survive a restart, and a crashed writer's batch is sent again.
import { randomUUID } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { type JetStreamClient, type JetStreamManager, type JsMsg, jetstream, jetstreamManager } from "@nats-io/jetstream";
import { connect, type NatsConnection } from "@nats-io/transport-node";
import { fail } from "../http/http.js";
import { busy } from "../http/shed.js";
import { ensureStreams, type Names, namesOf } from "./jetstream-setup.js";
import { deadText, giveUp, MAX_TRIES, PARTITIONS, partitionOf, retryDelayMs, waitText } from "./retry.js";
import { splitMessage } from "./split.js";
import { allSubjects, natsUnstickIo, unstick } from "./unstick.js";
import type { Handler, IngestMessage, IngestQueue, PutResult, QueueStats } from "./types.js";

export interface JetStreamOptions {
  /** Most bytes the work stream keeps. Past it, put answers 503. */
  maxBytes: number;
  prefix?: string;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
}

/** How often the writer looks for batches the queue server lost track of. */
const UNSTICK_MS = 60_000;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms).unref());
const encode = (m: unknown): Uint8Array => gzipSync(JSON.stringify(m));

/** Connect (retrying until the server answers) and make the streams. `url` is nats://user:password@host:port. */
export async function openJetStream(url: string, o: JetStreamOptions): Promise<JetStreamQueue> {
  const u = new URL(url);
  const nc = await connect({
    servers: `${u.hostname}:${u.port || "4222"}`,
    user: decodeURIComponent(u.username) || undefined,
    pass: decodeURIComponent(u.password) || undefined,
    name: "wizelens-cloud",
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
  });
  const jsm = await jetstreamManager(nc);
  const names = namesOf(o.prefix ?? "ingest");
  await ensureStreams(jsm, names, o.maxBytes);
  return new JetStreamQueue(nc, jsm, names, o);
}

export class JetStreamQueue implements IngestQueue {
  readonly kind = "jetstream";
  readonly #js: JetStreamClient;
  readonly #stops: (() => void)[] = [];
  #working = 0;
  #closed = false;

  constructor(
    private readonly nc: NatsConnection,
    private readonly jsm: JetStreamManager,
    private readonly n: Names,
    private readonly o: JetStreamOptions,
  ) {
    this.#js = jetstream(nc);
  }

  async put(m: IngestMessage): Promise<PutResult> {
    // Every message gets an id, so a batch sent again after a writer crash is written once.
    const msg = m.batchId ? m : { ...m, batchId: `q:${randomUUID()}` };
    const data = encode(msg);
    if (data.length > (this.nc.info?.max_payload ?? Infinity)) return this.#putSplit(msg);
    try {
      // NATS drops a repeated id inside its window; scoped by project, like ingest_seen.
      await this.#js.publish(this.n.subject(partitionOf(msg)), data, m.batchId ? { msgID: `${m.projectId}:${m.batchId}` } : undefined);
    } catch (err) {
      (this.o.log ?? console.error)(`[wizelens-cloud] ingest queue refused a batch: ${err instanceof Error ? err.message : String(err)}`);
      throw busy("The ingest queue is full or unreachable.");
    }
    return "queued";
  }

  async #putSplit(m: IngestMessage): Promise<PutResult> {
    const halves = splitMessage(m);
    if (!halves) return fail(413, "One item of this batch is larger than the ingest queue takes.");
    for (const h of halves) await this.put(h);
    return "queued";
  }

  consume(handle: Handler): void {
    for (let p = 0; p < PARTITIONS; p++) void this.#run(p, handle);
    const timer = setInterval(() => void this.unstick(Date.now()), UNSTICK_MS);
    timer.unref();
    this.#stops.push(() => clearInterval(timer));
  }

  /** Puts back in line batches a crashed queue server left behind its writers. */
  async unstick(now: number): Promise<number> {
    const moved = await unstick(natsUnstickIo(this.jsm, this.#js, this.n), allSubjects(this.n), now).catch((err) => {
      (this.o.log ?? console.error)(`[wizelens-cloud] ingest: could not check for stuck batches: ${err instanceof Error ? err.message : String(err)}`);
      return 0;
    });
    if (moved > 0) (this.o.log ?? console.error)(`[wizelens-cloud] ingest: put ${moved} stuck batches back in line (the queue server lost its place after a restart).`);
    return moved;
  }

  /** One partition's writer: takes the next message, writes it, acks; reconnects after an error. */
  async #run(p: number, handle: Handler): Promise<void> {
    while (!this.#closed) {
      try {
        const msgs = await (await this.#js.consumers.get(this.n.stream, this.n.durable(p))).consume({ max_messages: 1 });
        this.#stops.push(() => void msgs.stop());
        for await (const msg of msgs) await this.#deliver(msg, handle);
      } catch (err) {
        if (!this.#closed) (this.o.log ?? console.error)(`[wizelens-cloud] ingest writer ${p}: ${err instanceof Error ? err.message : String(err)}`);
        await wait(5000);
      }
    }
  }

  /** Write one message; on a failure wait and try again (its partition waits too). A batch the store refused goes to the dead stream; an outage waits. */
  async #deliver(msg: JsMsg, handle: Handler): Promise<void> {
    this.#working++;
    // A slow write keeps its claim: NATS sends a message again only after ack_wait (60 s) of silence.
    const beat = setInterval(() => msg.working(), 20_000);
    try {
      const m = JSON.parse(gunzipSync(msg.data).toString()) as IngestMessage;
      for (let tries = 1; ; tries++) {
        msg.working();
        try {
          await handle(m);
          return msg.ack();
        } catch (err) {
          if (this.#closed) return msg.nak();
          if (giveUp(err, tries)) return (await this.#bury(m, err), msg.term());
          if (tries === MAX_TRIES) (this.o.log ?? console.error)(waitText(m, err));
          await (this.o.sleep ?? wait)(retryDelayMs(tries));
        }
      }
    } catch (err) {
      (this.o.log ?? console.error)(`[wizelens-cloud] ingest: dropped an unreadable queue entry: ${String(err)}`);
      msg.term();
    } finally {
      clearInterval(beat);
      this.#working--;
    }
  }

  async #bury(m: IngestMessage, err: unknown): Promise<void> {
    (this.o.log ?? console.error)(deadText(m, err));
    const reason = err instanceof Error ? err.message : String(err);
    await this.#js.publish(this.n.dead, encode({ ...m, reason })).catch(() => {});
  }

  announce(projectId: string): void {
    this.nc.publish(this.n.changes, projectId);
  }

  onAnnounce(fn: (projectId: string) => void): void {
    const sub = this.nc.subscribe(this.n.changes, { callback: (err, msg) => void (!err && fn(msg.string())) });
    this.#stops.push(() => sub.unsubscribe());
  }

  async stats(now: number): Promise<QueueStats> {
    const [work, dead] = await Promise.all([this.jsm.streams.info(this.n.stream), this.jsm.streams.info(this.n.deadStream)]);
    const s = work.state;
    return { messages: s.messages, bytes: s.bytes, oldestAgeMs: s.messages > 0 ? Math.max(0, now - Date.parse(s.first_ts)) : 0, dead: dead.state.messages };
  }

  /** For tests: resolves once nothing waits and nothing is being written. */
  async idle(timeoutMs = 10_000): Promise<void> {
    for (const until = Date.now() + timeoutMs; Date.now() < until; await wait(50)) {
      if (this.#working === 0 && (await this.stats(Date.now())).messages === 0) return;
    }
    throw new Error("The ingest queue did not empty.");
  }

  /** Stop taking messages and let the one being written finish. What waits stays in the stream for the next start. */
  async close(drainMs = 10_000): Promise<void> {
    this.#closed = true;
    this.#stops.forEach((stop) => stop());
    for (const until = Date.now() + drainMs; this.#working > 0 && Date.now() < until; ) await wait(50);
    await this.nc.drain().catch(() => {});
  }
}
