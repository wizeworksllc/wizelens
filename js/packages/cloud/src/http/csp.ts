// The dashboard's Content-Security-Policy, sent report-only, and the route that logs what it would block.
import type { IncomingMessage } from "node:http";
import type { Ctx } from "../app.js";

/** Below `/_wizelens/`. Browsers post here without the dashboard header. */
export const CSP_REPORT_PATH = "api/csp-report";

// frame-ancestors joins when this is enforced: browsers ignore it in a report-only policy (the edge sends X-Frame-Options).
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** Headers for a dashboard page: the policy, reported to `reportUrl` (report-uri for older browsers, report-to for newer). */
export function dashboardCspHeaders(reportUrl: string): Record<string, string> {
  return {
    "Content-Security-Policy-Report-Only": `${POLICY}; report-uri ${reportUrl}; report-to csp`,
    "Reporting-Endpoints": `csp="${reportUrl}"`,
  };
}

export interface Violation {
  directive: string;
  blocked: string;
  page: string;
  source: string;
}

const MAX_BODY = 64 * 1024;
const MAX_FIELD = 200;
const SEEN_MS = 3600_000;
const MAX_SEEN = 1000;

/** An address without its query or fragment, which can hold tokens; keywords such as "inline" stay as they are. */
function bare(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  try {
    const u = new URL(s);
    return `${u.origin}${u.pathname}`.slice(0, MAX_FIELD);
  } catch {
    return s.slice(0, MAX_FIELD);
  }
}

function one(b: Record<string, unknown>): Violation | null {
  const directive = String(b.effectiveDirective ?? b["effective-directive"] ?? b["violated-directive"] ?? "").split(" ")[0]!;
  if (!directive) return null;
  const file = bare(b.sourceFile ?? b["source-file"]);
  const line = b.lineNumber ?? b["line-number"];
  return { directive, blocked: bare(b.blockedURL ?? b["blocked-uri"]) || "inline", page: bare(b.documentURL ?? b["document-uri"]), source: file && line ? `${file}:${String(line)}` : file };
}

/** Violations from either format: report-uri (`{"csp-report": {...}}`) or the Reporting API (`[{type: "csp-violation", body}]`). */
export function violationsOf(text: string): Violation[] {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return [];
  }
  const bodies = Array.isArray(v)
    ? v.filter((r: { type?: unknown }) => r?.type === "csp-violation").map((r: { body?: unknown }) => r.body)
    : [(v as { "csp-report"?: unknown } | null)?.["csp-report"]];
  return bodies.flatMap((b) => (b && typeof b === "object" ? (one(b as Record<string, unknown>) ?? []) : []));
}

const seen = new Map<string, number>();

/** True once per violation shape per hour, so one busy page cannot flood the log. */
export function firstInHour(v: Violation, now: number): boolean {
  const key = `${v.directive} ${v.blocked} ${v.source}`;
  const last = seen.get(key);
  if (last !== undefined && last > now - SEEN_MS) return false;
  if (seen.size >= MAX_SEEN) seen.clear();
  seen.set(key, now);
  return true;
}

async function readCapped(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    if ((size += buf.length) > MAX_BODY) return "";
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/** Log what the policy would block, once per shape per hour, and answer 204 whatever was sent. */
export async function cspReport(ctx: Ctx): Promise<void> {
  const now = ctx.app.config.now();
  for (const v of violationsOf(await readCapped(ctx.req))) {
    if (!firstInHour(v, now)) continue;
    console.warn(`[wizelens-cloud] CSP (report-only) would block ${v.directive} ${v.blocked} on ${v.page}${v.source ? ` from ${v.source}` : ""}`);
  }
  ctx.res.writeHead(204).end();
}
