import { describe, expect, it } from "vitest";
import { STUCK_AFTER_MS, type Stored, type UnstickIo, unstick } from "./unstick.js";

const NOW = 10_000_000;

/** A fake queue server: messages per subject, writer floors, and what was re-sent. */
function fake(stored: Record<string, Stored[]>, floors: Record<string, number>) {
  const sent: { subject: string; id: string }[] = [];
  const removed: number[] = [];
  const io: UnstickIo = {
    floors: async () => new Map(Object.entries(floors)),
    next: async (subject, seq) => (stored[subject] ?? []).find((m) => m.seq >= seq && !removed.includes(m.seq)) ?? null,
    resend: async (subject, _data, id) => void sent.push({ subject, id }),
    remove: async (seq) => void removed.push(seq),
  };
  return { io, sent, removed };
}
const at = (seq: number, ageMs: number): Stored => ({ seq, timeMs: NOW - ageMs, data: new Uint8Array([seq]) });

describe("unstick", () => {
  it("re-sends batches stored behind their writer and deletes the old copies", async () => {
    const f = fake({ "i.p.0": [at(5, 3_600_000), at(6, 3_600_000), at(20, 1000)] }, { "i.p.0": 10 });
    expect(await unstick(f.io, ["i.p.0"], NOW)).toBe(2);
    expect(f.sent).toEqual([
      { subject: "i.p.0", id: `unstick:5:${NOW - 3_600_000}` },
      { subject: "i.p.0", id: `unstick:6:${NOW - 3_600_000}` },
    ]);
    expect(f.removed).toEqual([5, 6]);
  });

  it("leaves a batch alone that its writer has not reached yet", async () => {
    const f = fake({ "i.p.1": [at(11, 3_600_000)] }, { "i.p.1": 10 });
    expect(await unstick(f.io, ["i.p.1"], NOW)).toBe(0);
  });

  it("leaves a young batch alone: it may be acked a moment from now", async () => {
    const f = fake({ "i.p.2": [at(3, STUCK_AFTER_MS - 1)] }, { "i.p.2": 10 });
    expect(await unstick(f.io, ["i.p.2"], NOW)).toBe(0);
  });

  it("does nothing on an empty queue", async () => {
    const f = fake({}, { "i.p.0": 10 });
    expect(await unstick(f.io, ["i.p.0", "i.p.1"], NOW)).toBe(0);
  });
});
