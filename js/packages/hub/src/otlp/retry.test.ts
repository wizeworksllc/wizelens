import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { handleOtlp, RetryLater } from "./index.js";

let server: Server | undefined;
afterEach(() => server?.close());

/** A server whose every write fails with `err`, and the address to post to. */
async function failing(err: Error): Promise<string> {
  server = createServer((req, res) => void handleOtlp("traces", req, res, () => Promise.reject(err), []));
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1/traces`;
}

const body = JSON.stringify({ resourceSpans: [{ resource: { attributes: [{ key: "service.name", value: { stringValue: "api" } }] }, scopeSpans: [{ spans: [{ traceId: "0af7651916cd43dd8448eb211c80319c", spanId: "b7ad6b7169203331", name: "GET /", startTimeUnixNano: "1", endTimeUnixNano: "2" }] }] }] });
const post = (url: string) => fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });

describe("OTLP answers when a write cannot be taken", () => {
  it("is 503 with Retry-After for RetryLater, so the exporter keeps the data", async () => {
    const res = await post(await failing(new RetryLater("busy", 5)));
    expect(res.status).toBe(503);
    expect(res.headers.get("retry-after")).toBe("5");
    expect(await res.json()).toEqual({ code: 14, message: "busy" });
  });

  it("is still 400 for any other write error", async () => {
    expect((await post(await failing(new Error("bad")))).status).toBe(400);
  });
});
