import type { CloudApp } from "../app.js";

/** A batch older than this in the queue means the writer is behind: say so in the log. */
const BEHIND_MS = 10_000;

/** Every minute: one log line when the writer is behind or gave up a batch. Returns the job. */
export function queueReport(app: CloudApp, log: (line: string) => void = console.log): () => Promise<void> {
  let dead = 0;
  return async () => {
    const s = await app.queue.stats(app.config.now());
    if (s.oldestAgeMs < BEHIND_MS && s.dead === dead) return;
    dead = s.dead;
    log(`[wizelens-cloud] ingest queue: ${s.messages} batches wait (${(s.bytes / 1e6).toFixed(1)} MB), oldest ${Math.round(s.oldestAgeMs / 1000)} s, ${s.dead} given up.`);
  };
}
