import { afterEach, describe, expect, it } from "vitest";
import type { Cloud } from "./server.js";
import { setupOwner, startCloud } from "./test/cloud.js";

let cloud: Cloud;
afterEach(async () => {
  await cloud?.close();
  cloud = undefined!;
});

const batch = (metrics: boolean) =>
  JSON.stringify({
    sender: { service: "shop", environment: "prod" },
    spans: [],
    logs: [],
    metrics: metrics ? [{ name: "process.cpu.utilization", kind: "gauge", unit: "1", service: "shop", attributes: {}, timeMs: Date.now(), value: 0.5 }] : [],
  });

describe("ingest when the cloud is behind", () => {
  it("answers 503 with Retry-After while the batch's metric lane is behind, and 204 otherwise", async () => {
    let url: string;
    ({ cloud, url } = await startCloud());
    const { owner, orgId, projectId } = await setupOwner(cloud, url);
    const token = (await owner.call<{ token: string }>("POST", `api/orgs/${orgId}/keys`, { kind: "ingest", projectIds: [projectId] })).body.token;
    const send = (metrics: boolean) => fetch(`${url}/_wizelens/api/ingest`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: batch(metrics) });
    cloud.app.telemetry.backlogMs = () => 10_000;
    const busy = await send(true);
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("5");
    expect(((await busy.json()) as { error: string }).error).toMatch(/10 s behind/);
    // A heartbeat or a batch without metrics never waits on a metric lane.
    expect((await send(false)).status).toBe(204);
    cloud.app.telemetry.backlogMs = () => 0;
    expect((await send(true)).status).toBe(204);
  });
});
