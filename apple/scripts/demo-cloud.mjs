#!/usr/bin/env node
// A throwaway WizeLens Cloud in memory with a day of sample traffic, for working on the apps: node apple/scripts/demo-cloud.mjs [port]
// SIMULATOR=<its id, or booted> makes notices arrive on that simulator.
// LAN=1 lets a real iPhone or iPad on this network in, and anyone else on it: its password is public.
import { randomBytes } from "node:crypto";
import { hostname } from "node:os";
import { createCloud } from "../../js/packages/cloud/dist/index.js";
import { simulatorPush } from "./simulator-push.mjs";

const port = Number(process.argv[2] ?? 5977);
const lan = !!process.env.LAN;
const base = `http://${lan ? hostname().replace(/(\.local)?$/, ".local") : "localhost"}:${port}`;
const ACCOUNT = { email: "demo@wizelens.test", password: "demo-lantern-orchard", name: "Demo Person" };
const MIN = 60_000;
const cookies = new Map();
const hex = (n) => randomBytes(n).toString("hex");
// A fixed sequence, so every run looks the same.
let seed = 7;
const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

async function call(method, path, body, headers = {}) {
  const cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch(`${base}/_wizelens/${path}`, {
    method,
    headers: { "Content-Type": "application/json", "X-WizeLens-Client": "dashboard", Origin: base, Cookie: cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  for (const set of res.headers.getSetCookie()) {
    const [k, ...v] = set.split(";")[0].split("=");
    cookies.set(k.trim(), v.join("="));
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

const ROUTES = [
  { service: "shop-api", method: "GET", route: "/products", ms: 45, weight: 6, sql: "SELECT * FROM products WHERE active = $1 LIMIT 24" },
  { service: "shop-api", method: "GET", route: "/products/:id", ms: 30, weight: 5, sql: "SELECT * FROM products WHERE id = $1" },
  { service: "shop-api", method: "POST", route: "/checkout", ms: 220, weight: 2, sql: "INSERT INTO orders (customer_id, total) VALUES ($1, $2)", error: ["PaymentDeclinedError", "Card processor answered 502"] },
  { service: "accounts", method: "POST", route: "/login", ms: 90, weight: 2, sql: "SELECT * FROM users WHERE email = $1", error: ["TimeoutError", "Session store did not answer in 2000 ms"] },
];
const PICKS = ROUTES.flatMap((r) => Array(r.weight).fill(r));

/** One request and its query. The checkout fails often in the last half hour, and now and then before. */
function request(atMs, now) {
  const r = PICKS[Math.floor(rnd() * PICKS.length)];
  const bad = now - atMs < 30 * MIN && r.route === "/checkout";
  const failed = !!r.error && rnd() < (bad ? 0.6 : 0.02);
  const durationMs = Math.round(r.ms * (0.6 + rnd() * 1.2) * (bad ? 4 : 1));
  const traceId = hex(16);
  const root = { traceId, spanId: hex(8), parentSpanId: null, name: `${r.method} ${r.route}`, kind: "server", category: "http.server", service: r.service, startMs: atMs, durationMs, status: failed ? "error" : "unset", statusMessage: failed ? r.error[1] : null,
    attributes: { "http.request.method": r.method, "http.route": r.route, "url.path": r.route.replace(":id", String(Math.ceil(rnd() * 90))), "http.response.status_code": failed ? 500 : 200, "service.version": now - atMs < 40 * MIN ? "2.4.1" : "2.4.0" },
    events: failed ? [{ name: "exception", timeMs: atMs + durationMs - 2, attributes: { "exception.type": r.error[0], "exception.message": r.error[1], "exception.stacktrace": `${r.error[0]}: ${r.error[1]}\n    at charge (src/payments.ts:48:11)\n    at checkout (src/checkout.ts:112:9)` } }] : [] };
  const db = { ...root, spanId: hex(8), parentSpanId: root.spanId, name: r.sql.split(" ")[0], kind: "client", category: "db", startMs: atMs + 3, durationMs: Math.max(2, Math.round(durationMs * 0.4)), status: "unset", statusMessage: null, attributes: { "db.system.name": "postgresql", "db.query.text": r.sql }, events: [] };
  return [root, db];
}

async function send(key, spans) {
  for (const service of new Set(spans.map((s) => s.service))) {
    const own = spans.filter((s) => s.service === service);
    for (let i = 0; i < own.length; i += 400) {
      const res = await fetch(`${base}/_wizelens/api/ingest`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ sender: { service, environment: "production" }, spans: own.slice(i, i + 400) }) });
      if (!res.ok) throw new Error(`ingest: ${res.status} ${await res.text()}`);
    }
  }
}

/** A day of traffic, denser toward now. */
async function traffic(orgId, projectId, perDay) {
  const key = (await call("POST", `api/orgs/${orgId}/keys`, { kind: "ingest", name: "demo", projectIds: [projectId] })).token;
  const now = Date.now();
  const spans = [];
  for (let i = 0; i < perDay; i++) spans.push(...request(now - 5_000 - Math.floor(rnd() ** 1.6 * 23 * 60 * MIN), now));
  await send(key, spans);
  return setInterval(() => void send(key, [1, 2, 3].flatMap(() => request(Date.now() - 1_000, Date.now()))).catch(() => undefined), 5_000);
}

async function rules(projectId) {
  const rule = (name, metric, op, threshold, more = {}) => call("POST", `api/projects/${projectId}/alerts`, { name, metric, op, threshold, windowMs: 15 * MIN, channels: [], ...more });
  await rule("Checkout errors", "error_rate", ">", 5, { service: "shop-api", endpoint: "POST /checkout", remindMs: 60 * MIN });
  await rule("Slow shop", "p95_ms", ">", 2_000);
  await rule("No traffic", "requests", "<", 1);
}

async function checks(projectId) {
  const check = (name, url) => call("POST", `api/projects/${projectId}/uptime`, { name, url, intervalMin: 1, timeoutMs: 5_000 });
  // With LAN on, the cloud refuses private addresses, as a real one does.
  await check("Storefront", lan ? "https://example.com/" : `${base}/healthz`);
  await check("Partner API", lan ? "https://example.com:81/health" : "http://localhost:1/health");
}

// The public address must match what the simulator opens, and both are this Mac.
const cloud = await createCloud({ database: "memory", port, host: lan ? "0.0.0.0" : "127.0.0.1", publicUrl: base, allowPrivateTargets: !lan, alertIntervalMs: 10_000, osv: false, ingestPerMinute: 100_000,
  ...(process.env.SIMULATOR && (await simulatorPush(process.env.SIMULATOR))) });
await cloud.listen();
const token = new URL(cloud.setupLink().replace("#/", "")).searchParams.get("token");
await call("POST", "api/auth/sign-up/email", ACCOUNT, { "x-wizelens-setup-token": token });
const org = (await call("GET", "api/me")).orgs[0];
await call("PATCH", `api/orgs/${org.id}/projects/${org.projects[0].id}`, { name: "Shop" }).catch(() => undefined);
await rules(org.projects[0].id);
await checks(org.projects[0].id);
await traffic(org.id, org.projects[0].id, 4_000);
console.log(`Demo cloud: ${base}\n  email     ${ACCOUNT.email}\n  password  ${ACCOUNT.password}\nStop it with Ctrl+C; nothing is kept.`);
