import { generateKeyPairSync, verify } from "node:crypto";
import { createServer, type Http2Server, type IncomingHttpHeaders } from "node:http2";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it } from "vitest";
import { notify } from "../alerts/evaluate.js";
import { ruleById } from "../repo/alerts.js";
import type { Cloud } from "../server.js";
import { type Client, invite, joinWithInvite, setupOwner, startCloud } from "../test/cloud.js";
import { openPush } from "./options.js";

interface Got { headers: IncomingHttpHeaders; body: { aps: { alert: { title: string; subtitle?: string }; category?: string }; wizelens?: Record<string, string> } }
const keys = generateKeyPairSync("ec", { namedCurve: "P-256" });
const apnsKey = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString().replaceAll("\n", "\\n");
const PHONE = "a".repeat(64);
const VIC = "b".repeat(64);

let [apple, got, gone]: [Http2Server, Got[], Set<string>] = [undefined!, [], new Set()];
let [cloud, url, owner, orgId, projectId]: [Cloud, string, Client, string, string] = [undefined!, "", undefined!, "", ""];

beforeEach(async () => {
  [got, gone] = [[], new Set()];
  apple = createServer((req, res) => {
    let text = "";
    req.on("data", (c: Buffer) => (text += c.toString()));
    req.on("end", () => {
      got.push({ headers: req.headers, body: JSON.parse(text) as Got["body"] });
      const off = gone.has(req.url.split("/").at(-1)!);
      res.writeHead(off ? 410 : 200).end(off ? '{"reason":"Unregistered"}' : "");
    });
  });
  await new Promise<void>((r) => apple.listen(0, "127.0.0.1", r));
  const apnsUrl = `http://127.0.0.1:${(apple.address() as AddressInfo).port}`;
  ({ cloud, url } = await startCloud({ apnsKey, apnsKeyId: "KEY1234567", apnsTeamId: "TEAM123456", apnsUrl }));
  ({ owner, orgId, projectId } = await setupOwner(cloud, url));
});
afterEach(async () => {
  await cloud?.close();
  apple.close();
});

async function fire(state: "fired" | "resolved" | "test" = "fired"): Promise<string> {
  const rule = { name: "Checkout errors", metric: "error_rate", op: ">", threshold: 5, windowMs: 900_000, channels: [] };
  const id = (await owner.call<{ id: string }>("POST", `api/projects/${projectId}/alerts`, rule)).body.id;
  return notify(cloud.app, (await ruleById(cloud.app.db, projectId, id))!, state, 12, cloud.app.config.now());
}

it("pushes a firing alert with a token Apple can check, and says so on the event", async () => {
  expect((await owner.call("PUT", "api/me/push", { token: PHONE, sandbox: true })).body).toMatchObject({ available: true, registered: true, projects: [{ projectId, on: true }] });
  expect(await fire()).toBe("app: sent to 1 of 1 device");
  const { headers, body } = got[0]!;
  expect(headers).toMatchObject({ ":path": `/3/device/${PHONE}`, "apns-topic": "com.wizelens.app", "apns-push-type": "alert" });
  expect(body).toMatchObject({ aps: { alert: { title: "Alert: Checkout errors", subtitle: "My app" }, category: "ALERT_FIRING" }, wizelens: { orgId, projectId, state: "fired" } });
  const [head, claims, sig] = String(headers.authorization).replace("bearer ", "").split(".") as [string, string, string];
  expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: keys.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"))).toBe(true);
  expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: "TEAM123456" });
});

it("offers no buttons on a resolved alert, and leaves a rule's test to its channels", async () => {
  await owner.call("PUT", "api/me/push", { token: PHONE });
  await fire("resolved");
  expect(got[0]!.body.aps.category).toBeUndefined();
  expect(await fire("test")).toBe("no channels");
  expect(got).toHaveLength(1);
});

it("tells only people who may see the project, have it on, and are signed in", async () => {
  const vic = await joinWithInvite(url, await invite(owner, orgId, "vic@acme.io", "viewer"), "vic@acme.io");
  await vic.call("PUT", "api/me/push", { token: VIC });
  expect(await fire()).toBe("app: sent to 1 of 1 device");
  expect((await vic.call("PATCH", "api/me/push", { projects: [{ projectId, on: false }] })).body).toMatchObject({ projects: [{ on: false }] });
  expect(await fire()).toBe("no channels");
  await vic.call("PATCH", "api/me/push", { projects: [{ projectId, on: true }] });
  const [{ id: vicId } = { id: "" }] = await cloud.app.db.query<{ id: string }>("SELECT id FROM users WHERE email = 'vic@acme.io'");
  await cloud.app.db.query("INSERT INTO project_roles (project_id, user_id, role) VALUES ($1, $2, 'none')", [projectId, vicId]);
  expect(await fire()).toBe("no channels");
  await cloud.app.db.query("DELETE FROM project_roles");
  await vic.call("POST", "api/auth/sign-out", {});
  expect(await fire()).toBe("no channels");
  expect((await vic.call("PUT", "api/me/push", { token: VIC })).status).toBe(401);
});

it("moves a device to its newest sign-in, and forgets it when Apple says the app is gone", async () => {
  const vic = await joinWithInvite(url, await invite(owner, orgId, "vic@acme.io", "viewer"), "vic@acme.io");
  await owner.call("PUT", "api/me/push", { token: PHONE });
  await vic.call("PUT", "api/me/push", { token: PHONE });
  expect((await owner.call("GET", "api/me/push")).body).toMatchObject({ registered: false });
  gone.add(PHONE);
  expect(await fire()).toBe("app: sent to 0 of 1 device");
  expect((await vic.call("GET", "api/me/push")).body).toMatchObject({ registered: false });
});

it("sends a test to this device, and checks what it is given", async () => {
  expect((await owner.call("POST", "api/me/push/test")).status).toBe(400);
  expect((await owner.call("PUT", "api/me/push", { token: "../../x" })).status).toBe(400);
  expect((await owner.call("PATCH", "api/me/push", { projects: [{ projectId: "other", on: true }] })).status).toBe(404);
  await owner.call("PUT", "api/me/push", { token: PHONE });
  expect((await owner.call("POST", "api/me/push/test")).body).toEqual({ sent: true });
});

it("is off without a key, and refuses half a setup", () => {
  expect(openPush({})).toBeNull();
  expect(() => openPush({ apnsKey })).toThrow("WIZELENS_CLOUD_APNS_KEY_ID");
  expect(() => openPush({ apnsKey: "nope", apnsKeyId: "a", apnsTeamId: "b" })).toThrow(".p8");
});
