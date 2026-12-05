import type { IncomingMessage } from "node:http";
import { Transform } from "node:stream";
import { redactSignals } from "@wizeworks/lens-core/internal";
import type { Ctx } from "../app.js";
import { bearerOf, fail, sendJson } from "../http/http.js";
import type { RateLimiter } from "../http/limiter.js";
import { type ApiKey, type IngestScope, keyAllows, keyByToken } from "../repo/projects.js";
import { batchIdOf, type IngestGate, shedIfBehind } from "../http/shed.js";
import type { PutResult } from "../queue/index.js";
import { handleOtlp, type HubWrite, type OtlpSignal, parseIngest, parseJson, readBody } from "@wizeworks/lens-hub/internal";

export type IngestKey = ApiKey & { orgId: string };

/** The ingest key of the call. Add-ons send it from WIZELENS_TOKEN, OTLP apps as a bearer header. */
async function ingestKey(ctx: Ctx, limiter: RateLimiter): Promise<IngestKey> {
  const token = bearerOf(ctx.req);
  if (!token?.startsWith("wl_ik_")) return fail(401, "Send an ingest key: Authorization: Bearer wl_ik_...");
  const key = await keyByToken(ctx.app.db, token, ctx.app.config.now());
  if (!key || key.kind !== "ingest") return fail(401, "This ingest key is not valid, or it expired.");
  if (!limiter.take(key.id)) fail(429, "Too many calls for this key. Slow down and retry.");
  return key;
}

/** The project of an ingest key, for calls that are not telemetry (source map uploads). */
export const ingestProject = async (ctx: Ctx, limiter: RateLimiter): Promise<string> => (await ingestKey(ctx, limiter)).projectIds[0]!;

/** 429 when the organization reached its Free GB or its spend cap. Add-ons and OTLP exporters back off and retry. */
export async function overLimit(ctx: Ctx, orgId: string): Promise<boolean> {
  const message = await ctx.app.billing.limits.blocked(orgId);
  if (message) sendJson(ctx.res, 429, { error: message }, { "Retry-After": "3600" });
  return !!message;
}

/** The request body as sent (before gzip is undone), counted as it is read: what a GB means on the bill. */
export function counted(req: IncomingMessage): { req: IncomingMessage; bytes: () => number } {
  let n = 0;
  const pass = new Transform({ transform: (chunk: Buffer, _enc, done) => ((n += chunk.length), done(null, chunk)) });
  req.on("error", (err) => pass.destroy(err));
  req.pipe(pass);
  return { req: Object.assign(pass, { headers: req.headers, method: req.method, url: req.url }) as unknown as IncomingMessage, bytes: () => n };
}

/** Only the signals the key may send, with the project's extra keys hidden too. */
async function allowed(ctx: Ctx, key: IngestKey, w: HubWrite): Promise<HubWrite> {
  const may = (s: IngestScope) => keyAllows(key, s);
  const own = (await ctx.app.settings.get(key.projectIds[0]!)).redactKeys;
  return redactSignals({ ...w, spans: may("traces") ? w.spans : [], logs: may("logs") ? w.logs : [], metrics: may("metrics") ? w.metrics : [] }, own);
}

/** Queue one write of the key's project; it counts for usage once the queue has it. */
export const enqueue = (ctx: Ctx, key: IngestKey, batchId: string | null) => async (raw: HubWrite): Promise<PutResult> => {
  const now = ctx.app.config.now();
  const projectId = key.projectIds[0]!;
  const w = await allowed(ctx, key, raw);
  // Without a queue the write runs in the call: turn it away while its metric lane is behind.
  if (ctx.app.queue.kind === "inline") shedIfBehind(ctx.app.telemetry, projectId, w, now);
  const done = await ctx.app.queue.put({ projectId, orgId: key.orgId, batchId, acceptedMs: now, write: w });
  ctx.app.billing.usage.add(key.orgId, { spans: w.spans.length, logs: w.logs.length, points: w.metrics?.length ?? 0 });
  return done;
};

/** 204 when the batch is written, 202 when it is queued to be written. */
export const answer = (done: PutResult): number => (done === "written" ? 204 : 202);

/** `POST api/ingest`: a WizeLens add-on batch. */
export async function ingestBatch(ctx: Ctx, limiter: RateLimiter, gate: IngestGate): Promise<void> {
  const key = await ingestKey(ctx, limiter);
  if (await overLimit(ctx, key.orgId)) return;
  await gate.run(async () => {
    const body = counted(ctx.req);
    let w: HubWrite | null;
    try {
      w = parseIngest(parseJson(await readBody(body.req)), ctx.app.config.redactKeys);
    } catch {
      return fail(400, "The body is not valid JSON.");
    }
    if (!w) return fail(400, "sender.service is required.");
    const done = await enqueue(ctx, key, batchIdOf(ctx.req))(w);
    ctx.app.billing.usage.add(key.orgId, { bytes: body.bytes() });
    ctx.res.writeHead(answer(done)).end();
  });
}

/** `POST /v1/traces`, `/v1/logs`, and `/v1/metrics`: OpenTelemetry apps and collectors. A key may be limited to some of them. */
export async function ingestOtlp(ctx: Ctx, signal: OtlpSignal, limiter: RateLimiter, gate: IngestGate): Promise<void> {
  const key = await ingestKey(ctx, limiter);
  if (!keyAllows(key, signal)) fail(403, `This ingest key may not send ${signal}.`);
  if (await overLimit(ctx, key.orgId)) return;
  await gate.run(async () => {
    const body = counted(ctx.req);
    const id = batchIdOf(ctx.req);
    // One export can hold several writes (one per resource): each gets its own id, the same on a resend. OTLP answers 200 either way.
    let n = 0;
    await handleOtlp(signal, body.req, ctx.res, async (w) => void (await enqueue(ctx, key, id && `${id}:${n++}`)(w)), ctx.app.config.redactKeys);
    if (ctx.res.statusCode === 200) ctx.app.billing.usage.add(key.orgId, { bytes: body.bytes() });
  });
}
