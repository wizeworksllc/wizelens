import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import { isSensitiveKey } from "@wizeworks/lens-core/internal";
import { isIntake, SELF_REDACT } from "./self-trace.js";
import type { Cloud } from "./server.js";
import { startCloud } from "./test/cloud.js";

type Batch = { sender: { service: string }; spans?: { name: string; attributes: Record<string, unknown> }[] };

let cloud: Cloud | undefined;
let hub: Server | undefined;
afterEach(async () => {
  await cloud?.close();
  await new Promise((r) => (hub ? hub.close(r) : r(null)));
  cloud = hub = undefined;
});

/** A stand-in for the web pods: keeps every batch the cloud sends about itself. */
async function fakeHub(): Promise<{ url: string; batches: Batch[] }> {
  const batches: Batch[] = [];
  hub = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks);
      if (raw.length) batches.push(JSON.parse((req.headers["content-encoding"] === "gzip" ? gunzipSync(raw) : raw).toString()) as Batch);
      res.writeHead(204).end();
    });
  });
  await new Promise<void>((r) => hub!.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(hub.address() as AddressInfo).port}`, batches };
}

describe("the cloud traces itself", () => {
  it("never traces intake: ingest, OTLP, browser data, health, and the change stream", () => {
    for (const p of ["/healthz", "/v1/traces", "/_wizelens/api/ingest", "/_wizelens/b/wl_bk_x/api/client-spans", "/_wizelens/api/changes"]) expect(isIntake(p)).toBe(true);
    for (const p of ["/_wizelens/api/models/overview", "/_wizelens/", "/api/auth/get-session"]) expect(isIntake(p)).toBe(false);
  });

  it("hides hashes and verifiers but keeps status codes", () => {
    for (const k of ["key_hash", "token_hash", "code_verifier", "authorization"]) expect(isSensitiveKey(k, SELF_REDACT)).toBe(true);
    for (const k of ["http.response.status_code", "state", "db.query.text"]) expect(isSensitiveKey(k, SELF_REDACT)).toBe(false);
  });

  it("sends its dashboard calls, not its intake, to the self endpoint", async () => {
    const self = await fakeHub();
    let url: string;
    ({ cloud, url } = await startCloud({ selfToken: "wl_ik_self", selfEndpoint: self.url }));
    await fetch(`${url}/_wizelens/api/models/overview`);
    await fetch(`${url}/_wizelens/api/ingest`, { method: "POST", body: "{}" });
    const spans = async () => self.batches.flatMap((b) => b.spans ?? []);
    for (let i = 0; i < 40 && (await spans()).length === 0; i++) await new Promise((r) => setTimeout(r, 100));
    const paths = (await spans()).map((s) => String(s.attributes["url.path"] ?? s.name));
    expect(paths.some((p) => p.includes("models/overview"))).toBe(true);
    expect(paths.some((p) => p.includes("api/ingest"))).toBe(false);
    expect(self.batches[0]!.sender.service).toBe("wizelens-cloud");
  });
});
