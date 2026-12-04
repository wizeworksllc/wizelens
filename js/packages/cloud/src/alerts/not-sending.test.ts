import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { Cloud } from "../server.js";
import { setupOwner, startCloud } from "../test/cloud.js";
import { evaluateAll } from "./evaluate.js";
import { notSendingMessage } from "./not-sending.js";

let cloud: Cloud;
const closers: (() => void)[] = [];
afterEach(async () => {
  closers.splice(0).forEach((c) => c());
  await cloud?.close();
  cloud = undefined!;
});

async function receiver(): Promise<{ url: string; texts: string[] }> {
  const texts: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c: Buffer) => (body += c.toString()));
    req.on("end", () => (texts.push(body), res.writeHead(200).end()));
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  closers.push(() => server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`, texts };
}

describe("Services not sending", () => {
  it("fires when an add-on goes quiet for the window, leaves idle OTLP apps alone, and resolves when it sends again", async () => {
    const hook = await receiver();
    const clock = { now: 1_800_000_000_000 };
    let url: string;
    ({ cloud, url } = await startCloud({ now: () => clock.now, allowPrivateTargets: true, alertIntervalMs: 3_600_000 }));
    const { owner, orgId, projectId } = await setupOwner(cloud, url);
    const key = (await owner.call<{ token: string }>("POST", `api/orgs/${orgId}/keys`, { kind: "ingest", projectIds: [projectId] })).body.token;
    const auth = { Authorization: `Bearer ${key}` };
    const heartbeat = () => fetch(`${url}/_wizelens/api/ingest`, { method: "POST", headers: auth, body: JSON.stringify({ sender: { service: "api", environment: "prod" }, spans: [], logs: [] }) });
    const otlp = { resourceSpans: [{ resource: { attributes: [{ key: "service.name", value: { stringValue: "py-worker" } }] }, scopeSpans: [{ spans: [{ traceId: "0af7651916cd43dd8448eb211c80319c", spanId: "b7ad6b7169203331", name: "job", startTimeUnixNano: `${clock.now}000000`, endTimeUnixNano: `${clock.now + 5}000000` }] }] }] };
    const rule = { name: "Quiet", metric: "not_sending", op: ">", threshold: 0, windowMs: 900_000, remindMs: 0, channels: [{ kind: "webhook", url: hook.url }] };
    expect((await owner.call("POST", `api/projects/${projectId}/alerts`, rule)).status).toBe(201);
    expect((await heartbeat()).status).toBe(204);
    const sent = await fetch(`${url}/v1/traces`, { method: "POST", headers: { ...auth, "Content-Type": "application/json" }, body: JSON.stringify(otlp) });
    expect(sent.status).toBe(200);
    expect((await cloud.app.db.query("SELECT 1 FROM service_minutes WHERE service = 'py-worker'")).length).toBe(1);
    await evaluateAll(cloud.app);
    expect(hook.texts).toEqual([]);
    clock.now += 16 * 60_000;
    await evaluateAll(cloud.app);
    expect(hook.texts).toHaveLength(1);
    expect(hook.texts[0]).toContain("1 service stopped sending: api (prod) 15 min ago");
    expect(hook.texts[0]).not.toContain("py-worker");
    await heartbeat();
    await evaluateAll(cloud.app);
    expect(hook.texts[1]).toContain("Every service is sending again.");
  });

  it("is refused where the host does not track sending", async () => {
    const { parseAlertRule } = await import("@wizeworks/lens-core/internal");
    const r = await parseAlertRule({ name: "Quiet", metric: "not_sending", op: ">", threshold: 0, windowMs: 900_000, channels: [] }, { checkUrl: async () => null });
    expect(r).toMatch(/does not track when services stop sending/);
  });

  it("names at most five senders", () => {
    const list = ["a", "b", "c", "d", "e", "f"].map((service) => ({ service, environment: "", lastMs: 0 }));
    expect(notSendingMessage(list, "fired", 600_000)).toBe("6 services stopped sending: a 10 min ago, b 10 min ago, c 10 min ago, d 10 min ago, e 10 min ago, and 1 more");
    expect(notSendingMessage(list.slice(0, 1), "remind", 600_000)).toBe("Still not sending: a 10 min ago");
  });
});
