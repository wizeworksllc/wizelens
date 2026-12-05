import { context, ROOT_CONTEXT } from "@opentelemetry/api";
import { suppressTracing } from "@opentelemetry/core";
import type { HubSender, MetricPoint, SendState } from "@wizeworks/lens-core/internal";
import { buildBatch, countOf, MAX_ITEMS, type PendingBatch, putBack, type Queues, retryAfterS } from "./hub-batch.js";
import type { MetricStore } from "./metrics/store.js";
import type { StoreEvent, TraceStore } from "./store.js";

export interface HubExporterOptions {
  /** Hub base URL, for example "http://localhost:5960". */
  url: string;
  token?: string;
  sender: () => HubSender;
  /** How often to send. Default 1000 ms. */
  intervalMs?: number;
  /** Most items waiting to be sent. The oldest are dropped first. Default 20000. */
  maxQueue?: number;
  warn?: (message: string) => void;
  now?: () => number;
}

const HEARTBEAT_MS = 10_000;
const MAX_BACKOFF_MS = 30_000;
const TIMEOUT_MS = 5000;
/** Timeouts of one batch before it is split: a batch the hub cannot take in time would otherwise block every later one. */
const SPLIT_AFTER_TIMEOUTS = 2;

/** The hub's answer: its status (0 when it could not be reached) and how long it asked to wait. */
type Answer = { status: number; retryAfterS: number | null };

/** Sends every new span, log, remote, and metric point to the hub in batches; a hub that is down never slows the app. */
export class HubExporter {
  readonly url: string;
  readonly #o: HubExporterOptions;
  readonly #now: () => number;
  readonly #q: Queues = { spans: [], logs: [], remotes: [], metrics: [] };
  /** The batch being sent, kept whole (same key) until the hub takes it. */
  #pending: PendingBatch | null = null;
  /** Items per batch: halved when a batch is split, doubled back after each success. */
  #limit = MAX_ITEMS;
  #timer: ReturnType<typeof setInterval> | undefined;
  #sending: Promise<void> | null = null;
  #lastSentMs = 0;
  #failures = 0;
  #retryAtMs = 0;
  #warned = false;
  #reason: string | null = null;
  dropped = 0;

  constructor(options: HubExporterOptions) {
    this.#o = options;
    this.url = options.url;
    this.#now = options.now ?? Date.now;
  }

  /** How sending goes, for the dashboard: waiting for the first batch, fine, or failing and why. */
  get sendState(): SendState {
    const lastSentMs = this.#lastSentMs || undefined;
    if (this.#reason) return { state: "failing", reason: this.#reason, lastSentMs };
    return lastSentMs ? { state: "ok", lastSentMs } : { state: "waiting" };
  }

  get queued(): number {
    return countOf(this.#q) + (this.#pending ? countOf(this.#pending.items) : 0);
  }

  attach(store: TraceStore): () => void {
    return store.subscribe((e) => this.add(e));
  }

  /** Forward the add-on's metric points too. */
  attachMetrics(metrics: MetricStore): () => void {
    return metrics.subscribe((points) => this.addMetrics(points));
  }

  addMetrics(points: readonly MetricPoint[]): void {
    this.#q.metrics.push(...points);
    this.#trim();
  }

  add(e: StoreEvent): void {
    if (e.type === "span") this.#q.spans.push(e.span);
    else if (e.type === "log") this.#q.logs.push({ traceId: e.traceId, log: e.log });
    else this.#q.remotes.push({ traceId: e.traceId, endpoint: e.endpoint });
    this.#trim();
  }

  #trim(): void {
    const max = this.#o.maxQueue ?? 20_000;
    // Metric points go first: a trace is worth more than one sample. The batch in flight is never trimmed.
    for (const list of [this.#q.metrics, this.#q.spans, this.#q.logs, this.#q.remotes] as unknown[][]) {
      const over = this.queued - max;
      if (over <= 0) return;
      const n = Math.min(over, list.length);
      list.splice(0, n);
      this.dropped += n;
    }
  }

  start(): void {
    if (this.#timer) return;
    this.#timer = setInterval(() => void this.tick(), this.#o.intervalMs ?? 1000);
    this.#timer.unref?.();
    void this.tick();
  }

  /** Send one batch when there is data, or a heartbeat when it is time. */
  async tick(): Promise<void> {
    if (this.#sending || this.#now() < this.#retryAtMs) return;
    if (this.queued === 0 && this.#now() - this.#lastSentMs < HEARTBEAT_MS) return;
    this.#sending = this.#sendBatch().finally(() => (this.#sending = null));
    await this.#sending;
  }

  async #sendBatch(): Promise<void> {
    const batch = (this.#pending ??= buildBatch(this.#q, this.#o.sender(), this.#limit));
    const answer = await this.#post(batch);
    if (answer.status >= 200 && answer.status < 300) {
      this.#pending = null;
      this.#limit = Math.min(MAX_ITEMS, this.#limit * 2);
      return this.#ok();
    }
    this.#settleFailed(batch, answer.status);
    this.#fail(answer);
  }

  /** After a failed send: keep the batch whole to resend with its key, split it when it keeps timing out or is too large, or drop what the hub can never take. */
  #settleFailed(batch: PendingBatch, status: number): void {
    const items = countOf(batch.items);
    if (status === 0) batch.timeouts++;
    if ((status === 413 || batch.timeouts >= SPLIT_AFTER_TIMEOUTS) && items > 1) {
      this.#pending = null;
      this.#limit = Math.max(1, Math.ceil(Math.min(this.#limit, items) / 2));
      putBack(this.#q, batch);
      this.#trim();
    } else if (status === 400 || status === 413) {
      this.#pending = null;
      this.dropped += items;
    }
  }

  /** The hub's answer to one batch, gzip and keyed. Status 0 when it could not be reached in time. */
  async #post(batch: PendingBatch): Promise<Answer> {
    const headers: Record<string, string> = { "Content-Type": "application/json", "Content-Encoding": "gzip", "Idempotency-Key": batch.key };
    if (this.#o.token) headers.Authorization = `Bearer ${this.#o.token}`;
    try {
      // Tracing off: no span at all, even from a framework fetch wrapper (Next.js).
      const res = await context.with(suppressTracing(ROOT_CONTEXT), () =>
        fetch(`${this.url}/_wizelens/api/ingest`, { method: "POST", headers, body: new Uint8Array(batch.body), signal: AbortSignal.timeout(TIMEOUT_MS) }),
      );
      return { status: res.status, retryAfterS: retryAfterS(res.headers.get("retry-after"), this.#now()) };
    } catch {
      return { status: 0, retryAfterS: null };
    }
  }

  #ok(): void {
    if (this.#failures > 0 && this.#warned) this.#o.warn?.(`[wizelens] Connected to the hub at ${this.url} again.`);
    this.#failures = 0;
    this.#warned = false;
    this.#reason = null;
    this.#lastSentMs = this.#now();
  }

  #fail({ status, retryAfterS }: Answer): void {
    this.#failures++;
    this.#reason = this.#failText(status);
    // The hub's Retry-After wins: it knows when it can take the batch.
    const backoff = retryAfterS !== null ? retryAfterS * 1000 : Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(this.#failures, 5));
    this.#retryAtMs = this.#now() + Math.max(1000, backoff);
    if (this.#warned) return;
    this.#warned = true;
    this.#o.warn?.(`[wizelens] ${this.#reason} Traces stay in this app, and sending will retry.`);
  }

  /** Why the hub took nothing: unreachable, the key, a limit, or another answer. */
  #failText(status: number): string {
    if (status === 0) return `Could not reach the hub at ${this.url}.`;
    if (status === 401 || status === 403) {
      return this.#o.token
        ? `The hub at ${this.url} refused the key (${status}). Check WIZELENS_TOKEN: it must be a live ingest key (wl_ik_).`
        : `The hub at ${this.url} needs a key (${status}). Set WIZELENS_TOKEN to an ingest key (wl_ik_).`;
    }
    if (status === 429) return `The hub at ${this.url} asked to slow down (429): a limit of the key or the plan.`;
    if (status === 503) return `The hub at ${this.url} is busy (503) and asked to send again later.`;
    if (status === 413 || status === 400) return `The hub at ${this.url} refused a batch (${status}); it was split or dropped.`;
    return `The hub at ${this.url} answered ${status}.`;
  }

  /** Send what is left (best effort), then stop. */
  async stop(): Promise<void> {
    if (this.#timer) clearInterval(this.#timer);
    this.#timer = undefined;
    await this.#sending;
    this.#retryAtMs = 0;
    if (this.queued > 0) await this.tick();
  }
}
