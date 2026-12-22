// Traces waiting for their stats. One cloud process writes telemetry, so the queue lives in memory; a restart rebuilds it from ClickHouse.
import type { ChClient } from "./http.js";

export interface Dirty {
  project: string;
  traceId: string;
  env: string;
  /** The newest write. */
  updatedMs: number;
  /** When it last settled; 0 when never. */
  settledMs: number;
  /** Writes seen by this process, so a write during a settle is not missed when its time is not newer. */
  writes?: number;
}

const QUIET_MS = 5_000;
const BUSY_MS = 30_000;
const RECOVER_MS = 6 * 3_600_000;

export class SettleQueue {
  private items = new Map<string, Dirty>();
  /** Keys a settle batch holds, so an overlapping batch skips them. */
  private readonly busy = new Set<string>();

  /** A trace got new parts. Writers run side by side and can finish out of order, so the newest time wins. */
  touch(project: string, traceId: string, env: string, now: number): void {
    const k = `${project} ${traceId}`;
    const it = this.items.get(k);
    if (it) (it.updatedMs = Math.max(it.updatedMs, now)), (it.env ||= env), (it.writes = (it.writes ?? 0) + 1);
    else this.items.set(k, { project, traceId, env, updatedMs: now, settledMs: 0, writes: 1 });
  }

  /** Traces quiet for a while, or busy ones not settled for long: newest first. */
  due(now: number, limit: number): Dirty[] {
    const ready = [...this.items.entries()].filter(([k, d]) => !this.busy.has(k) && d.settledMs < d.updatedMs && (d.updatedMs <= now - QUIET_MS || d.settledMs <= now - BUSY_MS));
    return ready.map(([, d]) => d).sort((a, b) => b.updatedMs - a.updatedMs).slice(0, limit);
  }

  /** Due traces for one batch, held until settled or released. Copies, so a write that lands meanwhile keeps its trace dirty. */
  take(now: number, limit: number): Dirty[] {
    const out = this.due(now, limit).map((d) => ({ ...d }));
    for (const d of out) this.busy.add(`${d.project} ${d.traceId}`);
    return out;
  }

  /** A failed batch: its traces wait for the next run. */
  release(items: readonly Dirty[]): void {
    for (const d of items) this.busy.delete(`${d.project} ${d.traceId}`);
  }

  /** Settled as of `updatedMs`: done unless something came in since. */
  settled(d: Dirty, updatedMs: number): void {
    const k = `${d.project} ${d.traceId}`;
    this.busy.delete(k);
    const it = this.items.get(k);
    if (!it) return;
    if (it.updatedMs <= updatedMs && it.writes === d.writes) this.items.delete(k);
    else it.settledMs = Math.min(updatedMs, it.updatedMs - 1);
  }

  /** How many traces of a project (optionally one environment, last written at or before `before`) still wait. */
  count(project: string, env?: string, before = Infinity): number {
    let n = 0;
    for (const d of this.items.values()) if (d.project === project && (!env || d.env === env) && d.updatedMs <= before) n++;
    return n;
  }

  clear(project?: string): void {
    for (const [k, d] of this.items) if (!project || d.project === project) (this.items.delete(k), this.busy.delete(k));
  }

  get size(): number {
    return this.items.size;
  }

  /** On start: traces written lately that never settled (or changed after), from the update log. */
  async recover(ch: ChClient, now: number): Promise<number> {
    const found = await unsettled(ch, now);
    for (const [k, d] of found) this.items.set(k, d);
    return found.size;
  }

  /** A process that does not settle (the web role): the list as ClickHouse has it now, in place of the one it had. */
  async resync(ch: ChClient, now: number): Promise<void> {
    this.items = await unsettled(ch, now);
  }

  /** A trace whose stats are rebuilt from scratch (see `Rebuild`). Returns its key. */
  requeue(project: string, traceId: string, env: string, updatedMs: number): string {
    const k = `${project} ${traceId}`;
    const it = this.items.get(k);
    this.items.set(k, { project, traceId, env: it?.env || env, updatedMs: Math.max(it?.updatedMs ?? 0, updatedMs), settledMs: 0, writes: it?.writes });
    return k;
  }

  /** The trace with this key still waits. */
  has(key: string): boolean {
    return this.items.has(key);
  }
}

/** Traces written in the last hours that never settled, or changed after they did. */
async function unsettled(ch: ChClient, now: number): Promise<Map<string, Dirty>> {
  const rows = await ch.query<{ project_id: string; trace_id: string; env: string; u: number; s: number }>(
    `SELECT u.project_id, u.trace_id, any(u.env) AS env, max(u.updated_ms) AS u, any(s.settled_ms) AS s FROM trace_updates u
     LEFT JOIN (SELECT project_id, trace_id, settled_ms FROM settle_state FINAL
       PREWHERE (project_id, trace_id) IN (SELECT project_id, trace_id FROM trace_updates WHERE updated_ms > {p1:Float64})) s ON s.project_id = u.project_id AND s.trace_id = u.trace_id
     WHERE u.updated_ms > {p1:Float64} GROUP BY u.project_id, u.trace_id HAVING u > s`,
    [now - RECOVER_MS],
  );
  return new Map(rows.map((r) => [`${r.project_id} ${r.trace_id}`, { project: r.project_id, traceId: r.trace_id, env: r.env, updatedMs: r.u, settledMs: r.s }]));
}
