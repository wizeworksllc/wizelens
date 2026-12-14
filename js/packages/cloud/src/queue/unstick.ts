// After a crash NATS can reuse sequence numbers its writers are already past; this re-sends the batches stored there.
import type { JetStreamClient, JetStreamManager, MsgRequest } from "@nats-io/jetstream";
import type { Names } from "./jetstream-setup.js";
import { PARTITIONS } from "./retry.js";

/** A batch this old and behind its writer is stuck; a younger one may be mid-ack. */
export const STUCK_AFTER_MS = 120_000;

export interface Stored {
  seq: number;
  timeMs: number;
  data: Uint8Array;
}

/** What unstick needs from the queue server. */
export interface UnstickIo {
  /** Per subject: the highest sequence its writer is done with. */
  floors(): Promise<Map<string, number>>;
  /** The first message of `subject` at or after `seq`, or null. */
  next(subject: string, seq: number): Promise<Stored | null>;
  /** Send `data` again on `subject`. The same `id` twice is kept once. */
  resend(subject: string, data: Uint8Array, id: string): Promise<void>;
  remove(seq: number): Promise<void>;
}

/** Re-sends every stuck batch, then deletes its old copy. Returns how many it moved. */
export async function unstick(io: UnstickIo, subjects: string[], now: number): Promise<number> {
  const floors = await io.floors();
  let moved = 0;
  for (const subject of subjects) {
    const floor = floors.get(subject) ?? 0;
    for (let seq = 1; ; ) {
      const m = await io.next(subject, seq);
      if (!m || m.seq > floor || now - m.timeMs < STUCK_AFTER_MS) break;
      // Same id on a retry after a failed delete, so the batch is not queued twice.
      await io.resend(subject, m.data, `unstick:${m.seq}:${m.timeMs}`);
      await io.remove(m.seq);
      moved++;
      seq = m.seq + 1;
    }
  }
  return moved;
}

/** The real queue server behind UnstickIo. */
export function natsUnstickIo(jsm: JetStreamManager, js: JetStreamClient, n: Names): UnstickIo {
  return {
    async floors() {
      const out = new Map<string, number>();
      for await (const c of jsm.consumers.list(n.stream)) if (c.config.filter_subject) out.set(c.config.filter_subject, c.ack_floor.stream_seq);
      return out;
    },
    async next(subject, seq) {
      // The server takes next_by_subj here too; the client's type lists it only for direct gets.
      const req = { seq, next_by_subj: subject } as unknown as MsgRequest;
      const m = await jsm.streams.getMessage(n.stream, req).catch(() => null);
      return m ? { seq: m.seq, timeMs: m.time.getTime(), data: m.data } : null;
    },
    resend: async (subject, data, id) => void (await js.publish(subject, data, { msgID: id })),
    remove: async (seq) => void (await jsm.streams.deleteMessage(n.stream, seq)),
  };
}

export const allSubjects = (n: Names): string[] => Array.from({ length: PARTITIONS }, (_, p) => n.subject(p));
