// Trace reads on ClickHouse: lists from the bounds table, whole traces from the raw spans and logs.
import { buildTrace, type LogRecord, LOOSE_TRACE_PREFIX, type Span, type Trace } from "@wizeworks/lens-core/internal";
import { type TenantScope, tenantScope, type TraceQuery } from "../store.js";
import type { ChClient } from "./http.js";

const CHUNK = 500;
/** Lists look back this far first, and further only when they find too few traces. */
const LOOKBACKS_MS = [3_600_000, 86_400_000, 7 * 86_400_000, Number.POSITIVE_INFINITY];

/** Trace ids, newest start first, for one lookback. Row filters narrow before grouping; HAVING checks the merged bounds. */
async function idsWithin(ch: ChClient, t: TraceQuery, now: number, backMs: number): Promise<string[]> {
  const params: unknown[] = [t.scope.org, t.scope.projects];
  const p = (v: unknown, type: string) => (params.push(v), `{p${params.length}:${type}}`);
  const rows = ["org_id = {p1:String}", "has({p2:Array(String)}, project_id)"];
  if (Number.isFinite(backMs)) rows.push(`start_ms >= ${p(now - backMs, "Float64")}`);
  if (t.since !== undefined) rows.push(`updated_ms >= ${p(t.since, "Float64")}`);
  if (t.before !== undefined) rows.push(`start_ms < ${p(t.before, "Float64")}`);
  if (t.session) rows.push(`trace_id IN (SELECT trace_id FROM spans_raw WHERE org_id = {p1:String} AND has({p2:Array(String)}, project_id) AND session = ${p(t.session, "String")})`);
  if (t.noLoose) rows.push(`NOT startsWith(trace_id, ${p(LOOSE_TRACE_PREFIX, "String")})`);
  const having = ["1"];
  if (t.from !== undefined) having.push(`s >= ${p(t.from, "Float64")}`);
  if (t.before !== undefined) having.push(`s < ${p(t.before, "Float64")}`);
  if (t.env) having.push(`e = ${p(t.env, "String")}`);
  const sql = `SELECT trace_id, min(start_ms) AS s, max(env) AS e FROM trace_heads WHERE ${rows.join(" AND ")} GROUP BY trace_id
    HAVING ${having.join(" AND ")} ORDER BY s DESC, trace_id LIMIT ${Math.max(1, Math.floor(t.limit))}`;
  return (await ch.query<{ trace_id: string }>(sql, params)).map((r) => r.trace_id);
}

/** Newest traces that match, widening the lookback until enough are found. */
export async function findTraceIds(ch: ChClient, t: TraceQuery, now: number): Promise<string[]> {
  for (const back of LOOKBACKS_MS) {
    const ids = await idsWithin(ch, t, now, back);
    if (ids.length >= t.limit || !Number.isFinite(back)) return ids;
  }
  return [];
}

/** Each table's row key within a trace: a resent span or log line is one row, its newest version. */
const ROW_KEY = { spans_raw: "span_id", logs_raw: "key" } as const;

type RawRow = { trace_id: string; k: string; ver: number; json: string };

/** The newest version of each row, by trace: what FINAL gives, without FINAL. */
function newestByTrace(rows: readonly RawRow[], out: Map<string, string[]>): void {
  const best = new Map<string, RawRow>();
  for (const r of rows) {
    const id = `${r.trace_id} ${r.k}`;
    const old = best.get(id);
    if (!old || Number(r.ver) > Number(old.ver)) best.set(id, r);
  }
  for (const r of best.values()) out.set(r.trace_id, [...(out.get(r.trace_id) ?? []), r.json]);
}

async function jsonOf(ch: ChClient, table: "spans_raw" | "logs_raw", s: TenantScope, ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    // No FINAL: it turns off the trace id index and PREWHERE, and read every row of the table (6.2 million for 500 traces, 2026-12-21).
    const sql = `SELECT trace_id, ${ROW_KEY[table]} AS k, ver, json FROM ${table} PREWHERE trace_id IN {p3:Array(String)} WHERE org_id = {p1:String} AND project_id IN {p2:Array(String)}`;
    newestByTrace(await ch.query<RawRow>(sql, [s.org, s.projects, ids.slice(i, i + CHUNK)]), out);
  }
  return out;
}

/** Whole traces of a scope, in the order of `ids`. Spans that two projects both sent count once. */
export async function loadTraces(ch: ChClient, scope: TenantScope, ids: readonly string[]): Promise<Trace[]> {
  if (ids.length === 0) return [];
  const [spans, logs] = await Promise.all([jsonOf(ch, "spans_raw", scope, ids), jsonOf(ch, "logs_raw", scope, ids)]);
  return ids.map((id) => {
    const seen = new Set<string>();
    const s = (spans.get(id) ?? []).map((j) => JSON.parse(j) as Span).filter((x) => !seen.has(x.spanId) && seen.add(x.spanId));
    const l = (logs.get(id) ?? []).map((j) => JSON.parse(j) as LogRecord).sort((a, b) => a.timeMs - b.timeMs);
    return buildTrace(id, s, l, []);
  });
}

/** One trace, or undefined when nothing of it is stored. */
export async function getTrace(ch: ChClient, scope: TenantScope, traceId: string): Promise<Trace | undefined> {
  const [t] = await loadTraces(ch, scope, [traceId]);
  return t && t.spanCount + t.logs.length > 0 ? t : undefined;
}

/** The primary project's trace joined with its parts from `scope`; undefined when the primary project has none. */
export async function joinedTrace(ch: ChClient, primaryId: string, scope: TenantScope, traceId: string): Promise<Trace | undefined> {
  const own = await getTrace(ch, tenantScope(scope.org, [primaryId]), traceId);
  if (!own || scope.projects.every((id) => id === primaryId)) return own;
  return getTrace(ch, tenantScope(scope.org, [primaryId, ...scope.projects]), traceId);
}
