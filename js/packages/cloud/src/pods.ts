// What changes when the cloud runs as several pods: shared rate limits and new-data signals between pods.
import type { CloudApp } from "./app.js";
import { type Limiter, RateLimiter } from "./http/limiter.js";
import { SharedRateLimiter, SYNC_MS } from "./http/shared-limiter.js";

/** Calls per browser visitor per minute, on top of the key's own cap. */
export const VISITOR_PER_MINUTE = 300;

/** The ingest and browser-visitor limits: in memory for one process, shared through Postgres for web pods. */
export function limitersFor(app: CloudApp): { ingest: Limiter; visitor: Limiter; stop: () => void } {
  const { config, db } = app;
  if (config.role !== "web") {
    return { ingest: new RateLimiter(config.ingestPerMinute, 60_000, config.now), visitor: new RateLimiter(VISITOR_PER_MINUTE, 60_000, config.now), stop: () => {} };
  }
  const ingest = new SharedRateLimiter(db, "ingest", config.ingestPerMinute, 60_000, config.now);
  const visitor = new SharedRateLimiter(db, "visitor", VISITOR_PER_MINUTE, 60_000, config.now);
  const sync = () => void Promise.all([ingest.sync(), visitor.sync()]).catch((err: unknown) => console.error("[wizelens-cloud] rate counts failed:", err));
  const timer = setInterval(sync, SYNC_MS);
  timer.unref();
  return { ingest, visitor, stop: () => clearInterval(timer) };
}

/** The worker announces each project it settled; web pods pass it to their open dashboards (and drop cached models). */
export function relayChanges(app: CloudApp): void {
  const { queue, changes, config } = app;
  if (config.role === "worker") changes.onAny((projectId) => queue.announce?.(projectId));
  if (config.role === "web") queue.onAnnounce?.((projectId) => changes.emit(projectId));
}
