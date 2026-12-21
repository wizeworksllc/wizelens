// Series states the metric writer advanced, kept in its memory: each queue partition has one writer, so the newest state is the one it wrote.
import type { MetricState } from "@wizeworks/lens-core/internal";
import type { ChClient } from "./http.js";

const MAX_STATES = 200_000;
const TTL_MS = 10 * 60_000;

/** The newest version of each series, from the table and not the FINAL view: FINAL read every series of the project (1.8 million rows a batch, 2026-12-21). A tuple, so argMax keeps a null value. */
const STATE_SQL = `SELECT series_key, s.1 AS last_ms, s.2 AS last_value, s.3 AS last_hist FROM (
    SELECT series_key, argMax(tuple(last_ms, last_value, last_hist), ver) AS s FROM metric_series_t
    WHERE project_id = {p1:String} AND env = {p2:String} AND series_key IN {p3:Array(String)} GROUP BY series_key)`;

export const readSeriesStates = (ch: ChClient, project: string, env: string, keys: readonly string[]) =>
  ch.query<Record<string, unknown>>(STATE_SQL, [project, env, keys]);

/** States by project, env, and series key; least recently written first, so the oldest go when it is full. */
export class SeriesStates {
  readonly #states = new Map<string, { atMs: number; state: MetricState | null }>();

  constructor(
    private readonly max = MAX_STATES,
    private readonly ttlMs = TTL_MS,
  ) {}

  /** The kept state, null for a series without one, or undefined when it must be read. */
  get(project: string, env: string, key: string, now: number): MetricState | null | undefined {
    const id = `${project}\u0000${env}\u0000${key}`;
    const hit = this.#states.get(id);
    if (!hit) return undefined;
    if (now - hit.atMs < this.ttlMs) return hit.state;
    this.#states.delete(id);
    return undefined;
  }

  /** Keep what was just written. A state with no value or histogram reads back as none, so it is kept as none. */
  set(project: string, env: string, key: string, state: MetricState, now: number): void {
    const id = `${project}\u0000${env}\u0000${key}`;
    this.#states.delete(id);
    this.#states.set(id, { atMs: now, state: state.lastValue === null && state.lastHist === null ? null : state });
    if (this.#states.size > this.max) this.#states.delete(this.#states.keys().next().value!);
  }

  /** Forget a project, after its data was cleared. */
  dropProject(project: string): void {
    for (const id of this.#states.keys()) if (id.startsWith(`${project}\u0000`)) this.#states.delete(id);
  }

  get size(): number {
    return this.#states.size;
  }
}
