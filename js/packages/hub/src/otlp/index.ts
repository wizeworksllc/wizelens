import type { IncomingMessage, ServerResponse } from "node:http";
import { isProtobuf, parseJson, readBody } from "../body.js";
import type { HubWrite } from "../store.js";
import { type OtlpResourceLogs, writesFromLogs } from "./logs.js";
import { type OtlpResourceMetrics, writesFromMetrics } from "./metrics.js";
import { decodeLogs, decodeMetrics, decodeTraces } from "./proto.js";
import { type OtlpResourceSpans, writesFromSpans } from "./spans.js";

export type OtlpSignal = "traces" | "logs" | "metrics";

/** A write the server cannot take now. The sender keeps the data and sends it again after `afterS` seconds. */
export class RetryLater extends Error {
  constructor(
    message: string,
    readonly afterS: number,
  ) {
    super(message);
  }
}

/** The OTLP/HTTP paths the hub answers: the standard ones, so OTEL_EXPORTER_OTLP_ENDPOINT can point at the hub. */
export function otlpSignalOf(path: string): OtlpSignal | null {
  const m = /^(?:\/_wizelens)?\/v1\/(traces|logs|metrics)$/.exec(path);
  return m ? (m[1] as OtlpSignal) : null;
}

async function writesOf(signal: OtlpSignal, req: IncomingMessage, redactKeys: readonly string[]): Promise<HubWrite[]> {
  const body = await readBody(req);
  if (signal === "traces") {
    const list = isProtobuf(req) ? decodeTraces(body) : ((parseJson(body) as { resourceSpans?: OtlpResourceSpans[] })?.resourceSpans ?? []);
    return writesFromSpans(list, redactKeys);
  }
  if (signal === "metrics") {
    const list = isProtobuf(req) ? decodeMetrics(body) : ((parseJson(body) as { resourceMetrics?: OtlpResourceMetrics[] })?.resourceMetrics ?? []);
    return writesFromMetrics(list, redactKeys);
  }
  const list = isProtobuf(req) ? decodeLogs(body) : ((parseJson(body) as { resourceLogs?: OtlpResourceLogs[] })?.resourceLogs ?? []);
  return writesFromLogs(list, redactKeys);
}

/** Take one OTLP export. Answers in the format it was sent in, with an empty (full success) response. */
export async function handleOtlp(signal: OtlpSignal, req: IncomingMessage, res: ServerResponse, save: (w: HubWrite) => void | Promise<void>, redactKeys: readonly string[]): Promise<void> {
  const proto = isProtobuf(req);
  try {
    for (const w of await writesOf(signal, req, redactKeys)) await save(w);
  } catch (err) {
    // 503 + Retry-After is retryable in OTLP/HTTP (UNAVAILABLE); a 400 makes the exporter drop the data.
    if (err instanceof RetryLater) return void res.writeHead(503, { "Content-Type": "application/json", "Retry-After": String(err.afterS) }).end(JSON.stringify({ code: 14, message: err.message }));
    res.writeHead(400, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ code: 3, message: err instanceof Error ? err.message : "invalid body" }));
    return;
  }
  if (proto) res.writeHead(200, { "Content-Type": "application/x-protobuf" }).end();
  else res.writeHead(200, { "Content-Type": "application/json" }).end("{}");
}
