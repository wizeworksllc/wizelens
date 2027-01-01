import type { Ctx } from "../app.js";
import { principalOf, requireUser } from "../auth/principal.js";
import { fail, readJsonBody, sendJson } from "../http/http.js";
import type { Router } from "../http/router.js";
import { sendToDevices } from "../push/alert-push.js";
import { forgetSessionDevice, pushProjects, saveDevice, sessionDevice, setProjectPush } from "../repo/push.js";

/** Apple's device tokens are hex, 32 bytes today and "not a fixed size". */
const TOKEN = /^[0-9a-f]{64,200}$/;

/** The person and the session their device belongs to. */
async function caller(ctx: Ctx): Promise<{ userId: string; sessionId: string }> {
  const user = await requireUser(ctx);
  const p = await principalOf(ctx);
  return p?.kind === "user" ? { userId: user.id, sessionId: p.sessionId } : fail(401, "Sign in first.");
}

/** `GET api/me/push`: whether this cloud can push, whether this device gets notices, and from which projects. */
async function show(ctx: Ctx): Promise<void> {
  const { userId, sessionId } = await caller(ctx);
  const [device, projects] = await Promise.all([sessionDevice(ctx.app.db, sessionId), pushProjects(ctx.app.db, userId)]);
  sendJson(ctx.res, 200, { available: !!ctx.app.push, registered: !!device, projects });
}

/** `PUT api/me/push` with `{ token, sandbox }`: send notices to this device while this session lasts. */
async function register(ctx: Ctx): Promise<void> {
  const { userId, sessionId } = await caller(ctx);
  const b = await readJsonBody(ctx.req);
  const token = typeof b.token === "string" ? b.token.toLowerCase() : "";
  if (!TOKEN.test(token)) return fail(400, "Send the device token Apple gave the app, in hex.");
  await ctx.app.db.tx((q) => saveDevice(q, userId, sessionId, { token, sandbox: b.sandbox === true }, ctx.app.config.now()));
  await show(ctx);
}

/** `DELETE api/me/push`: no more notices on this device. */
async function forget(ctx: Ctx): Promise<void> {
  const { sessionId } = await caller(ctx);
  await forgetSessionDevice(ctx.app.db, sessionId);
  await show(ctx);
}

/** `PATCH api/me/push` with `{ projects: [{ projectId, on }] }`: pick projects, for all of this person's devices. */
async function change(ctx: Ctx): Promise<void> {
  const { userId } = await caller(ctx);
  const body = await readJsonBody(ctx.req);
  const asked = Array.isArray(body.projects) ? (body.projects as Record<string, unknown>[]) : [];
  const visible = new Set((await pushProjects(ctx.app.db, userId)).map((p) => p.projectId));
  if (asked.some((p) => typeof p?.projectId !== "string" || !visible.has(p.projectId))) return fail(404, "Project not found.");
  if (asked.some((p) => typeof p.on !== "boolean")) return fail(400, "Set on to true or false.");
  for (const p of asked) await setProjectPush(ctx.app.db, userId, p.projectId as string, p.on as boolean);
  await show(ctx);
}

/** `POST api/me/push/test`: one notice to this device now. */
async function test(ctx: Ctx): Promise<void> {
  const { sessionId } = await caller(ctx);
  if (!ctx.app.push) return fail(400, "This cloud is not set up to send notices to the app.");
  const device = await sessionDevice(ctx.app.db, sessionId);
  if (!device) return fail(400, "Turn on notifications on this device first.");
  const alert = { title: "WizeLens", body: "Notifications work on this device." };
  const sent = await sendToDevices(ctx.app, [device], { expiresMs: 5 * 60_000, payload: { aps: { alert, sound: "default" } } });
  sendJson(ctx.res, 200, { sent: sent === 1 });
}

export function pushRoutes(r: Router<Ctx>): void {
  r.on("GET", "api/me/push", show).on("PUT", "api/me/push", register).on("DELETE", "api/me/push", forget).on("PATCH", "api/me/push", change).on("POST", "api/me/push/test", test);
}
