import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Cloud } from "../server.js";
import { Client, type Me, setupOwner, startCloud } from "../test/cloud.js";

let [cloud, url, owner]: [Cloud, string, Client] = [undefined!, "", undefined!];
beforeEach(async () => {
  ({ cloud, url } = await startCloud());
  ({ owner } = await setupOwner(cloud, url));
});
afterEach(async () => void (await cloud?.close()));

const UA = { "User-Agent": "WizeLens/1.0 (iPhone; iOS 27.3)" };
const pair = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};
const codeFor = async (challenge: string) => (await owner.call<{ code: string }>("POST", "api/auth/wizelens/app-code", { challenge })).body.code;
const trade = (app: Client, code: string, verifier: string) => app.call("POST", "api/auth/wizelens/app-session", { code, verifier }, UA);

it("gives the app a session of its own, listed as a device and ended on its own", async () => {
  const { verifier, challenge } = pair();
  const app = new Client(url);
  expect((await trade(app, await codeFor(challenge), verifier)).status).toBe(200);
  const me = (await app.call<Me & { sessionId: string }>("GET", "api/me")).body;
  expect(me).toMatchObject({ signedIn: true, user: { email: "owner@acme.io" } });
  const devices = (await owner.call<{ id: string; userAgent: string }[]>("GET", "api/auth/wizelens/devices")).body;
  expect(devices.find((d) => d.id === me.sessionId)?.userAgent).toContain("WizeLens/");
  expect((await app.call("POST", "api/auth/sign-out", {})).status).toBe(200);
  expect((await owner.call<Me>("GET", "api/me")).body.signedIn).toBe(true);
});

it("refuses a code that was used, or that comes with another app's verifier", async () => {
  const [mine, other] = [pair(), pair()];
  const used = await codeFor(mine.challenge);
  expect((await trade(new Client(url), used, mine.verifier)).status).toBe(200);
  expect((await trade(new Client(url), used, mine.verifier)).status).toBe(401);
  const stolen = await codeFor(mine.challenge);
  expect((await trade(new Client(url), stolen, other.verifier)).status).toBe(401);
  // A wrong guess spends the code.
  expect((await trade(new Client(url), stolen, mine.verifier)).status).toBe(401);
});

it("needs a live sign-in: no code without one, and no session after it ends", async () => {
  const { verifier, challenge } = pair();
  expect((await new Client(url).call("POST", "api/auth/wizelens/app-code", { challenge })).status).toBe(401);
  expect((await owner.call("POST", "api/auth/wizelens/app-code", { challenge: "short" })).status).toBe(400);
  const code = await codeFor(challenge);
  await owner.call("POST", "api/auth/sign-out", {});
  expect((await trade(new Client(url), code, verifier)).status).toBe(401);
});

it("does not count as a recent sign-in when the browser's was long ago", async () => {
  const { verifier, challenge } = pair();
  await cloud.app.db.query("UPDATE sessions SET created_at = now() - interval '2 days'");
  const app = new Client(url);
  expect((await trade(app, await codeFor(challenge), verifier)).status).toBe(200);
  expect((await app.call("GET", "api/auth/list-sessions")).status).toBe(403);
});
