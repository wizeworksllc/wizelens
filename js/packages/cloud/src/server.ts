import { createRequire } from "node:module";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { PACKAGES_PATH, SOURCEMAPS_PATH } from "@wizeworks/lens-core/internal";
import { otlpSignalOf, RetryLater } from "@wizeworks/lens-hub/internal";
import { resolveUiDir, serveUi } from "@wizeworks/lens-node/internal";
import type { CloudApp, Ctx } from "./app.js";
import type { WizeAuth } from "./auth/auth.js";
import { authHandler } from "./auth/bridge.js";
import { AUTH_BASE_PATH } from "./auth/options.js";
import { wireAuth } from "./auth/wire.js";
import { createBilling } from "./billing/service.js";
import { STRIPE_WEBHOOK_PATH, stripeWebhook } from "./billing/webhook.js";
import { Changes } from "./changes.js";
import { SettingsCache } from "./repo/settings.js";
import { type CloudConfig, type CloudOptions, resolveConfig } from "./config.js";
import { openDb } from "./db/db.js";
import { migrate } from "./db/migrate.js";
import { HttpError, sendJson } from "./http/http.js";
import type { Limiter } from "./http/limiter.js";
import { IngestGate } from "./http/shed.js";
import { Router } from "./http/router.js";
import { startJobs } from "./jobs.js";
import { createMailer } from "./mail/mailer.js";
import { stopRoute } from "./mail/stop-route.js";
import { UNSUBSCRIBE_PATH } from "./mail/unsubscribe.js";
import { RESEND_WEBHOOK_PATH, resendWebhook } from "./mail/webhook.js";
import { CSP_REPORT_PATH, cspReport, dashboardCspHeaders } from "./http/csp.js";
import { openPush } from "./push/options.js";
import { openTelemetry } from "./telemetry/index.js";
import { allRoutes } from "./routes/index.js";
import { browserKeyOf, ingestBrowser } from "./routes/browser.js";
import { startSelfTrace } from "./self-trace.js";
import { limitersFor, relayChanges } from "./pods.js";
import { doesWork, servesWeb } from "./roles.js";
import { openQueue } from "./queue/index.js";
import { writeMessage } from "./queue/write.js";
import { ingestBatch, ingestOtlp } from "./routes/ingest.js";
import { ingestPackages } from "./routes/packages.js";
import { listProjectMaps, uploadSourceMap } from "./routes/sourcemaps.js";
import { cloudMapLoaders } from "./repo/sourcemaps.js";
import { serveOAuthMetadata } from "./routes/oauth-meta.js";
import { serveStoreProof } from "./routes/store-proofs.js";
import { forgetModels } from "./routes/models.js";

const require = createRequire(import.meta.url);
export const CLOUD_VERSION: string = (require("../package.json") as { version: string }).version;
const BASE = "/_wizelens";

export interface Cloud {
  readonly server: Server;
  readonly app: CloudApp;
  listen(): Promise<string>;
  /** The link that makes the first account, while no account exists. */
  setupLink(): string | null;
  close(): Promise<void>;
}

interface Parts {
  app: CloudApp;
  router: Router<Ctx>;
  ingest: Limiter;
  /** Ingest calls in progress, capped (see http/shed.ts). */
  gate: IngestGate;
  /** Browser keys: per visitor, on top of the per-key cap. */
  visitor: Limiter;
  uiDir: string | null;
  auth: () => (req: IncomingMessage, res: ServerResponse) => Promise<void>;
}

/** Changes from a browser must carry the dashboard header, so a page on another site cannot send them. */
const needsClientHeader = (req: IncomingMessage, sub: string) =>
  req.method !== "GET" && req.method !== "HEAD" && !req.headers.authorization && sub.startsWith("api/") && sub !== "api/ingest" && sub !== PACKAGES_PATH;

async function routeBase(p: Parts, ctx: Ctx, sub: string): Promise<void> {
  const { req, res } = ctx;
  if (sub === "api/ingest" && req.method === "POST") return ingestBatch(ctx, p.ingest, p.gate);
  // Pages on a key's sites post with a public browser key, from another origin.
  const browserKey = browserKeyOf(sub);
  if (browserKey) return ingestBrowser(ctx, browserKey, { key: p.ingest, visitor: p.visitor });
  if (sub === PACKAGES_PATH && req.method === "POST") return ingestPackages(ctx, p.ingest);
  // Build tools upload source maps with the project's ingest key.
  if (sub === SOURCEMAPS_PATH && req.method === "POST") return uploadSourceMap(ctx, p.ingest);
  if (sub === SOURCEMAPS_PATH && req.method === "GET") return listProjectMaps(ctx, p.ingest);
  // Resend signs its webhook, so it needs no dashboard header.
  if (sub === RESEND_WEBHOOK_PATH && req.method === "POST") return resendWebhook(ctx);
  // Stop links come from mail apps (RFC 8058 one-click POST), with the signed token as the only proof.
  if (sub === UNSUBSCRIBE_PATH && (req.method === "GET" || req.method === "POST")) return stopRoute(ctx);
  // Browsers send policy reports themselves, without the dashboard header.
  if (sub === CSP_REPORT_PATH && req.method === "POST") return cspReport(ctx);
  if (needsClientHeader(req, sub) && req.headers["x-wizelens-client"] !== "dashboard") throw new HttpError(403, "Missing the X-WizeLens-Client header.");
  const m = p.router.match(req.method ?? "GET", sub);
  if (m) return m.handler({ ...ctx, params: m.params });
  if (sub.startsWith("api/") || sub === "mcp") throw new HttpError(p.router.hasPath(sub) ? 405 : 404, "Not found.");
  if (req.method !== "GET" && req.method !== "HEAD") return void res.writeHead(405).end();
  for (const [k, v] of Object.entries(dashboardCspHeaders(`${p.app.baseUrl(req)}/_wizelens/${CSP_REPORT_PATH}`))) res.setHeader(k, v);
  await serveUi(p.uiDir, sub, res);
}

async function route(p: Parts, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? "/", "http://cloud.local");
  const path = url.pathname;
  const ctx: Ctx = { req, res, url, params: {}, app: p.app };
  if (path === "/healthz") return void res.writeHead(200, { "Content-Type": "text/plain" }).end("ok");
  // A worker pod answers only its health check: no Service sends it calls.
  if (!servesWeb(p.app.config.role)) return sendJson(res, 404, { error: "Not found." });
  if (path === "/" || path === BASE) return void res.writeHead(302, { Location: `${BASE}/${url.search}` }).end();
  if (path === STRIPE_WEBHOOK_PATH && req.method === "POST") return stripeWebhook(p.app, req, res);
  if (path.startsWith(`${AUTH_BASE_PATH}/`)) return p.auth()(req, res);
  if (path.startsWith("/.well-known/") && (await serveOAuthMetadata(p.app, req, res, path))) return;
  if (path.startsWith("/.well-known/") && serveStoreProof(p.app.config.storeProofs, req, res, path)) return;
  const signal = otlpSignalOf(path);
  if (signal && req.method === "POST") return ingestOtlp(ctx, signal, p.ingest, p.gate);
  if (path.startsWith(`${BASE}/`)) return routeBase(p, ctx, path.slice(BASE.length + 1));
  sendJson(res, 404, { error: "Not found." });
}

function onError(err: unknown, res: ServerResponse): void {
  if (res.headersSent) return void res.end();
  if (err instanceof RetryLater) return sendJson(res, 503, { error: err.message }, { "Retry-After": String(err.afterS) });
  if (err instanceof HttpError) return sendJson(res, err.status, { ...err.extra, error: err.message });
  console.error("[wizelens-cloud]", err);
  sendJson(res, 500, { error: "Something went wrong on the server." });
}

/** The database (migrated), the telemetry store (its stats rebuilt when the facts version changed), and the new-data signal. */
async function openStores(config: CloudConfig) {
  const db = await openDb(config.database);
  await migrate(db);
  const settings = new SettingsCache(db);
  const telemetry = await openTelemetry(config, db, settings);
  // Only the pod that settles rebuilds stats.
  if (doesWork(config.role)) await telemetry.checkFactsVersion();
  const changes = new Changes();
  changes.onAny(forgetModels);
  return { db, telemetry, changes, maps: cloudMapLoaders(db), settings, queue: await openQueue(config.queue, config.queueMaxMb) };
}

/** Mail, plans and usage (Stripe with billing on), and the auth wiring. */
async function openServices(config: CloudConfig, db: Awaited<ReturnType<typeof openDb>>) {
  const mailer = await createMailer(config, db);
  const billing = await createBilling(config, db);
  return { mailer, billing, wiring: await wireAuth(db, config, mailer, billing.stripe) };
}

/** Open the database, bring its schema up to date, and build the server. Call `listen()` to start. */
export async function createCloud(options: CloudOptions = {}): Promise<Cloud> {
  const config = resolveConfig(options);
  const stores = await openStores(config);
  const { mailer, billing, wiring } = await openServices(config, stores.db);
  let [auth, handler]: [WizeAuth | undefined, ReturnType<typeof authHandler> | undefined] = [undefined, undefined];
  let listenUrl = config.publicUrl ?? `http://localhost:${config.port}`;
  const app: CloudApp = {
    ...stores,
    config,
    version: CLOUD_VERSION,
    startedMs: config.now(),
    mailer,
    push: openPush(config),
    billing,
    secrets: wiring.secrets,
    get auth(): WizeAuth {
      if (!auth) throw new Error("The cloud is not listening yet.");
      return auth;
    },
    baseUrl: () => config.publicUrl ?? listenUrl,
  };
  const ready = (url: string) => ((listenUrl = url), (auth = wiring.start(url)), (handler = authHandler(auth, config.trustProxy)));
  if (config.publicUrl) ready(config.publicUrl);
  const limits = limitersFor(app);
  const parts: Parts = { app, router: allRoutes(), ingest: limits.ingest, visitor: limits.visitor, gate: new IngestGate(), uiDir: resolveUiDir(config.uiDir), auth: () => handler! };
  const self = startSelfTrace(app);
  const handle = (req: IncomingMessage, res: ServerResponse) => void route(parts, req, res).catch((err: unknown) => onError(err, res));
  const server = createServer(self ? self.wrap(handle) : handle);
  if (doesWork(config.role)) app.queue.consume(writeMessage(app));
  relayChanges(app);
  const jobs = config.jobs ? startJobs(app) : () => {};
  const stopJobs = () => (limits.stop(), jobs(), void self?.close());
  return {
    server,
    app,
    setupLink: wiring.setupLink,
    listen: () =>
      new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(config.port, config.host, () => {
          const { port } = server.address() as AddressInfo;
          if (!config.publicUrl) ready(`http://localhost:${port}`);
          resolve(config.publicUrl ?? `http://localhost:${port}`);
        });
      }),
    close: () => closeCloud(server, app, stopJobs),
  };
}

/** Stop jobs and calls, write what waits in the queue, then close the stores. */
async function closeCloud(server: ReturnType<typeof createServer>, app: CloudApp, stopJobs: () => void): Promise<void> {
  stopJobs();
  server.closeAllConnections?.();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await app.queue.close();
  await app.billing.usage.flush().catch((err: unknown) => console.error("[wizelens-cloud] usage flush failed:", err));
  await app.mailer.close();
  app.push?.close();
  await app.telemetry.close();
  await app.db.close();
}
