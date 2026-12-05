// The cloud traces itself (WIZELENS_CLOUD_SELF_TOKEN), but never its intake, so it never traces taking in its own data.
import type { IncomingMessage, ServerResponse } from "node:http";
import { MeterProvider, PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { DEFAULT_REDACT_KEYS } from "@wizeworks/lens-core/internal";
import { createWizeLens, instrumentPg, wizeLensMetricExporter } from "@wizeworks/lens-node";
import type { CloudApp } from "./app.js";
import type { QueueStats } from "./queue/index.js";
import { doesWork } from "./roles.js";
import { traceClickHouse } from "./telemetry/ch/http.js";

const METRICS_MS = 15_000;
/** Values bound to hash and verifier columns are hidden too. Not "code": it would hide status_code (OAuth codes are matched whole already). */
export const SELF_REDACT = [...DEFAULT_REDACT_KEYS, "hash", "verifier"];

type Handle = (req: IncomingMessage, res: ServerResponse) => void;

/** Ingest, health, and the live-change stream: never traced. */
export function isIntake(path: string): boolean {
  return path === "/healthz" || path.startsWith("/v1/") || /^\/_wizelens\/(api\/(ingest|packages|sourcemaps|changes)\b|b\/)/.test(path);
}

export interface SelfTrace {
  /** Wrap the server's request handler. */
  wrap(handle: Handle): Handle;
  close(): Promise<void>;
}

/** Off unless a self token is set. The add-on sends to the web pods (`selfEndpoint`), like any app. */
export function startSelfTrace(app: CloudApp): SelfTrace | null {
  const { config } = app;
  if (!config.selfToken) return null;
  const service = config.role === "all" ? "wizelens-cloud" : `wizelens-cloud-${config.role}`;
  const wl = createWizeLens({ service, endpoint: config.selfEndpoint ?? `http://localhost:${config.port}`, token: config.selfToken, dashboard: false, mcp: false, storage: "memory", basePath: "/_wizelens-self", enabled: true, redactKeys: SELF_REDACT });
  traceQueries(app, wl);
  const meters = doesWork(config.role) ? queueMeters(app, wl) : null;
  return {
    wrap: (handle) => (req, res) => (isIntake(new URL(req.url ?? "/", "http://x").pathname) ? handle(req, res) : wl.middleware(req, res, () => handle(req, res))),
    close: async () => {
      traceClickHouse(null);
      await meters?.shutdown();
      await wl.shutdown();
    },
  };
}

/** Postgres and ClickHouse calls inside a request become query spans, so slow queries and N+1 read the cloud too. */
function traceQueries(app: CloudApp, wl: ReturnType<typeof createWizeLens>): void {
  traceClickHouse((sql, params, fn) => wl.traceDb({ system: "clickhouse", adapter: "wizelens-ch", requireParent: true }, sql, params, fn));
  if (app.db.kind === "postgres") void import("pg").then((pg) => instrumentPg(wl, pg.default), () => {});
}

/** Queue depth, bytes, oldest age, and given-up batches, as gauges. */
function queueMeters(app: CloudApp, wl: ReturnType<typeof createWizeLens>): MeterProvider {
  let last: QueueStats = { messages: 0, bytes: 0, oldestAgeMs: 0, dead: 0 };
  const refresh = () => void app.queue.stats(app.config.now()).then((s) => (last = s), () => {});
  const timer = setInterval(refresh, METRICS_MS);
  timer.unref();
  refresh();
  const provider = new MeterProvider({ readers: [new PeriodicExportingMetricReader({ exporter: wizeLensMetricExporter(wl), exportIntervalMillis: METRICS_MS })] });
  const meter = provider.getMeter("wizelens-cloud");
  const gauge = (name: string, unit: string, read: (s: QueueStats) => number, description: string) =>
    meter.createObservableGauge(name, { unit, description }).addCallback((r) => r.observe(read(last)));
  gauge("wizelens.ingest.queue.messages", "{batch}", (s) => s.messages, "Batches waiting to be written.");
  gauge("wizelens.ingest.queue.bytes", "By", (s) => s.bytes, "Bytes waiting to be written.");
  gauge("wizelens.ingest.queue.oldest_age", "s", (s) => s.oldestAgeMs / 1000, "Age of the oldest waiting batch.");
  gauge("wizelens.ingest.queue.dead", "{batch}", (s) => s.dead, "Batches given up after every try.");
  const shutdown = provider.shutdown.bind(provider);
  return Object.assign(provider, { shutdown: () => (clearInterval(timer), shutdown()) });
}
