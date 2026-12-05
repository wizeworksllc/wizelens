import type { IngestMessage } from "./types.js";

const half = <T>(list: readonly T[] | undefined, second: boolean): T[] => {
  const all = list ?? [];
  const mid = Math.ceil(all.length / 2);
  return second ? all.slice(mid) : all.slice(0, mid);
};

/** A message too large for one queue entry, as two halves with their own batch ids; null when it holds one item. */
export function splitMessage(m: IngestMessage): [IngestMessage, IngestMessage] | null {
  const w = m.write;
  if (w.spans.length + w.logs.length + w.remotes.length + (w.metrics?.length ?? 0) <= 1) return null;
  const part = (second: boolean, tag: string): IngestMessage => ({
    ...m,
    batchId: m.batchId && `${m.batchId}:${tag}`,
    write: { ...w, spans: half(w.spans, second), logs: half(w.logs, second), remotes: half(w.remotes, second), metrics: half(w.metrics, second) },
  });
  return [part(false, "a"), part(true, "b")];
}
