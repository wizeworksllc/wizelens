import type { Queryable } from "../db/db.js";
import type { Limiter } from "./limiter.js";

/** How often a pod adds its counts to the shared ones. A burst can pass a limit by what other pods took in this time. */
export const SYNC_MS = 2_000;

type Count = { window: number; unsynced: number; shared: number };

/** A fixed-window limit shared by every web pod through Postgres: counted here, added to `rate_counts` every SYNC_MS. */
export class SharedRateLimiter implements Limiter {
  readonly #counts = new Map<string, Count>();

  constructor(
    private readonly db: Queryable,
    private readonly name: string,
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  take(key: string): boolean {
    const window = Math.floor(this.now() / this.windowMs) * this.windowMs;
    let c = this.#counts.get(key);
    if (!c || c.window !== window) this.#counts.set(key, (c = { window, unsynced: 0, shared: 0 }));
    if (c.shared + c.unsynced >= this.limit) return false;
    c.unsynced++;
    return true;
  }

  /** Add this pod's new counts to the shared ones, and learn the totals. Old windows are forgotten. */
  async sync(): Promise<void> {
    const window = Math.floor(this.now() / this.windowMs) * this.windowMs;
    for (const [k, c] of this.#counts) if (c.window < window) this.#counts.delete(k);
    const sent = [...this.#counts].map(([k, c]) => ({ k, c, n: c.unsynced }));
    if (sent.length === 0) return;
    // Every pod locks the rows in the same order, so two syncs wait for each other instead of deadlocking.
    sent.sort((x, y) => (x.k < y.k ? -1 : 1));
    const rows = await this.db.query<{ bucket: string; n: number }>(
      `INSERT INTO rate_counts (bucket, window_ms, n) SELECT b, $2, n FROM unnest($1::text[], $3::int[]) AS t(b, n)
       ON CONFLICT (bucket, window_ms) DO UPDATE SET n = rate_counts.n + EXCLUDED.n RETURNING bucket, n`,
      [sent.map((s) => `${this.name}:${s.k}`), window, sent.map((s) => s.n)],
    );
    const total = new Map(rows.map((r) => [r.bucket, Number(r.n)]));
    for (const s of sent) {
      s.c.unsynced -= s.n;
      s.c.shared = total.get(`${this.name}:${s.k}`) ?? s.c.shared;
    }
  }
}

/** Windows older than an hour, for the housekeeping job. */
export const pruneRateCounts = (db: Queryable, now: number): Promise<unknown> => db.query("DELETE FROM rate_counts WHERE window_ms < $1", [now - 3600_000]);
