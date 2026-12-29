// What each list page exports as CSV: its rows and columns, from the page model loaded with up to 5000 rows.
import { causeText, type ErrorGroup, type InsightGroup, type LogRow, type ModelOf, type Problem, type QueryRow, type RequestItem, type SecurityGroup, type ServiceRow, type TraceListItem, type UserRow } from "@wizeworks/lens-core/internal";
import { type CsvColumns, isoTime, round2, toCsv } from "./csv";

const ERRORS: CsvColumns<ErrorGroup> = [
  ["last_seen", (g) => isoTime(g.lastSeenMs)],
  ["first_seen", (g) => isoTime(g.firstSeenMs)],
  ["service", (g) => g.service],
  ["type", (g) => g.type],
  ["message", (g) => g.message],
  ["endpoint", (g) => g.endpoint],
  ["count", (g) => g.count],
  ["critical", (g) => g.critical],
  ["latest_trace_id", (g) => g.latest.traceId],
  ["group", (g) => g.key],
];

const LOGS: CsvColumns<LogRow> = [
  ["time", (r) => isoTime(r.timeMs)],
  ["level", (r) => r.level],
  ["service", (r) => r.service],
  ["category", (r) => r.category],
  ["message", (r) => r.message],
  ["trace", (r) => r.traceName],
  ["trace_id", (r) => r.traceId],
  ["span_id", (r) => r.spanId],
];

const QUERIES: CsvColumns<QueryRow> = [
  ["query", (q) => q.query],
  ["system", (q) => q.system],
  ["count", (q) => q.count],
  ["avg_ms", (q) => round2(q.avgMs)],
  ["p95_ms", (q) => (q.p95Ms === null ? "" : round2(q.p95Ms))],
  ["max_ms", (q) => round2(q.maxMs)],
  ["total_ms", (q) => round2(q.totalMs)],
  ["slow", (q) => q.slow],
  ["errors", (q) => q.errors],
  ["endpoints", (q) => q.endpoints.join(" ")],
  ["example_trace_id", (q) => q.exampleTraceId],
];

const TRACES: CsvColumns<TraceListItem> = [
  ["trace_id", (t) => t.traceId],
  ["path", (t) => t.path],
  ["duration_ms", (t) => round2(t.durationMs)],
  ["status", (t) => t.status],
  ["health", (t) => t.health],
  ["services", (t) => t.services.join(" ")],
];

const INSIGHTS: CsvColumns<InsightGroup> = [
  ["impact", (g) => g.impact],
  ["area", (g) => g.area],
  ["title", (g) => g.title],
  ["shape", (g) => g.shape],
  ["seen_in", (g) => g.occurrences],
  ["repeats", (g) => g.count],
  ["total_ms", (g) => round2(g.totalMs)],
  ["endpoints", (g) => g.endpoints.join(" ")],
  ["last_seen", (g) => isoTime(g.lastSeenMs)],
  ["example_trace_id", (g) => g.exampleTraceId],
];

const SECURITY: CsvColumns<SecurityGroup> = [
  ["severity", (g) => g.severity],
  ["owasp", (g) => g.owasp],
  ["kind", (g) => g.kind],
  ["title", (g) => g.title],
  ["evidence", (g) => g.shape],
  ["seen_in", (g) => g.occurrences],
  ["found", (g) => g.count],
  ["endpoints", (g) => g.endpoints.join(" ")],
  ["first_seen", (g) => isoTime(g.firstSeenMs)],
  ["last_seen", (g) => isoTime(g.lastSeenMs)],
  ["example_trace_id", (g) => g.exampleTraceId ?? ""],
];

const PROBLEMS: CsvColumns<Problem> = [
  ["status", (p) => (p.ongoing ? "ongoing" : "over")],
  ["problem", (p) => p.title],
  ["metric", (p) => p.worst?.metric ?? ""],
  ["peak", (p) => (p.worst ? round2(p.worst.peak.value) : "")],
  ["normal", (p) => (p.worst ? round2(p.worst.peak.normal) : "")],
  ["cause", (p) => (p.cause ? causeText(p.cause) : "")],
  ["services", (p) => p.services.map((s) => s.name).join(" ")],
  ["anomalies", (p) => p.anomalyCount],
  ["started", (p) => isoTime(p.startMs)],
  ["ended", (p) => (p.ongoing ? "" : isoTime(p.endMs))],
];

const REQUESTS: CsvColumns<RequestItem> = [
  ["time", (r) => isoTime(r.startMs)],
  ["method", (r) => r.method],
  ["path", (r) => r.path],
  ["endpoint", (r) => r.endpoint],
  ["status", (r) => r.status],
  ["duration_ms", (r) => round2(r.durationMs)],
  ["server_ms", (r) => round2(r.serverMs)],
  ["db_ms", (r) => round2(r.dbMs)],
  ["sql_queries", (r) => r.dbCount],
  ["fetch_calls", (r) => r.fetchCount],
  ["fetch_ms", (r) => round2(r.fetchMs)],
  ["render_ms", (r) => round2(r.renderMs)],
  ["network_ms", (r) => round2(r.networkMs)],
  ["service", (r) => r.service],
  ["errors", (r) => r.errors],
  ["insights", (r) => r.insights],
  ["user", (r) => r.user],
  ["client_address", (r) => r.clientAddress],
  ["request_id", (r) => r.requestId],
  ["trace_id", (r) => r.traceId],
  ["tags", (r) => r.tags.join(" ")],
];

const USERS: CsvColumns<UserRow> = [
  ["user", (u) => u.user],
  ["name", (u) => u.name],
  ["requests", (u) => u.requests],
  ["failed", (u) => u.errors],
  ["error_rate", (u) => round2(u.errorRate)],
  ["avg_ms", (u) => round2(u.avgMs)],
  ["p95_ms", (u) => round2(u.p95Ms)],
  ["last_seen", (u) => isoTime(u.lastSeenMs)],
];

const SERVICES: CsvColumns<ServiceRow> = [
  ["service", (r) => r.name],
  ["kind", (r) => r.kind],
  ["status", (r) => r.status],
  ["requests", (r) => r.requests],
  ["errors", (r) => r.errors],
  ["error_rate", (r) => round2(r.errorRate)],
  ["avg_ms", (r) => (r.avgMs === null ? "" : round2(r.avgMs))],
  ["p95_ms", (r) => (r.p95Ms === null ? "" : round2(r.p95Ms))],
];

/** Pages with an Export button, and how each turns its model into CSV. */
export const EXPORTS = {
  errors: (m: ModelOf<"errors">) => toCsv(ERRORS, m.groups),
  requests: (m: ModelOf<"requests">) => toCsv(REQUESTS, m.rows),
  users: (m: ModelOf<"users">) => toCsv(USERS, m.users),
  logs: (m: ModelOf<"logs">) => toCsv(LOGS, m.rows),
  database: (m: ModelOf<"database">) => toCsv(QUERIES, m.queries),
  traces: (m: ModelOf<"traces">) => toCsv(TRACES, m.recent),
  insights: (m: ModelOf<"insights">) => toCsv(INSIGHTS, m.groups),
  problems: (m: ModelOf<"problems">) => toCsv(PROBLEMS, m.problems),
  services: (m: ModelOf<"services">) => toCsv(SERVICES, m.list),
  security: (m: ModelOf<"security">) => toCsv(SECURITY, m.groups),
} as const;

export type ExportPage = keyof typeof EXPORTS;
