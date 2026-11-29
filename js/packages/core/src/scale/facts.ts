// Facts: small flat records from one trace (list rows and rollup contributions), built with the stats code.
import { ANALYSIS_DEFAULTS } from "../analysis.js";
import { DEFAULT_SLOW_MS } from "../health.js";
import { isLooseTraceId } from "../loose.js";
import type { LogRow } from "../stats/logs.js";
import { requestUserName, requestWith } from "../stats/requests.js";
import { type CriticalSpan, traceDurationOf } from "../stats/traces.js";
import type { Trace } from "../types.js";
import { isListedTrace } from "../uptime/check.js";
import { type Contribution, contribution, withServices } from "./agg.js";
import { dbFacts } from "./facts-db.js";
import { errorFacts, logFacts } from "./facts-errors.js";
import { type RequestItem, requestItemOf, traceCritical, type TraceItem, traceItemOf, traceLogRows } from "./facts-lists.js";
import { renderFacts } from "./facts-render.js";
import { requestContributions } from "./facts-requests.js";
import { endpointFacts } from "./facts-endpoints.js";
import { releaseFacts } from "./facts-releases.js";
import { serviceFacts, traceServices } from "./facts-services.js";
import { securityFacts } from "./facts-security.js";
import { uptimeFacts } from "./facts-uptime.js";

/** Bump when fact semantics change: hosts then rebuild their facts and rollups. */
export const FACTS_VERSION = 20;
/** A trace waits a few seconds for its stats on purpose; only one written longer ago than this counts as stats running behind. */
export const SETTLE_BEHIND_MS = 60_000;
/** Slow query threshold that hosts fix when a trace settles; the same as `analyzeTrace`'s default. */
export const FACT_SLOW_QUERY_MS = ANALYSIS_DEFAULTS.slowQueryMs;
/** Critical span candidates kept per trace. */
export const FACT_CRITICAL_PER_TRACE = 5;

/** N+1 threshold that hosts use when a project sets none; the same as `analyzeTrace`'s default. */
export const FACT_N_PLUS_ONE = ANALYSIS_DEFAULTS.nPlusOneThreshold;

export interface FactOptions {
  slowQueryMs: number;
  nPlusOneThreshold: number;
  criticalPerTrace: number;
}

export const DEFAULT_FACT_OPTIONS: FactOptions = { slowQueryMs: FACT_SLOW_QUERY_MS, nPlusOneThreshold: FACT_N_PLUS_ONE, criticalPerTrace: FACT_CRITICAL_PER_TRACE };

export interface TraceFacts {
  traceId: string;
  startMs: number;
  /** Null when the trace is not a request (a page view, a job). */
  request: RequestItem | null;
  /** Null for the lines outside a request (a loose trace) and for an uptime check: neither is a trace to list. */
  trace: TraceItem | null;
  logs: LogRow[];
  critical: CriticalSpan[];
  /** Raw, with exact item times. */
  contributions: Contribution[];
}

function traceContributions(t: Trace): Contribution[] {
  return withServices(contribution("trace", "", t.startMs, { sum: t.spanCount, c: [traceDurationOf(t) >= DEFAULT_SLOW_MS ? 1 : 0] }), traceServices(t));
}

function buildFacts(trace: Trace, o: FactOptions): TraceFacts {
  const row = requestWith(trace, o);
  const logs = traceLogRows(trace);
  const loose = isLooseTraceId(trace.traceId);
  // An uptime check is WizeLens's own probe: the Uptime page shows it, the Traces list and its cards do not (as Requests).
  const listed = isListedTrace(trace);
  const contributions = [
    ...(listed ? traceContributions(trace) : []),
    ...(row ? requestContributions(row, requestUserName(trace)) : []),
    ...serviceFacts(trace),
    ...endpointFacts(trace),
    ...dbFacts(trace, o.slowQueryMs),
    ...errorFacts(trace, row?.user ?? null),
    ...logFacts(logs),
    ...renderFacts(trace),
    ...releaseFacts(trace),
    ...uptimeFacts(trace),
    ...(loose ? [] : securityFacts(trace, row)),
  ];
  return {
    traceId: trace.traceId,
    startMs: trace.startMs,
    request: row ? requestItemOf(row) : null,
    trace: listed ? traceItemOf(trace) : null,
    logs,
    critical: traceCritical(trace, o.criticalPerTrace),
    contributions,
  };
}

const cache = new WeakMap<Trace, Map<string, TraceFacts>>();

/** The facts of one trace. Cached per trace object and options. */
export function traceFacts(trace: Trace, options: Partial<FactOptions> = {}): TraceFacts {
  const o = { ...DEFAULT_FACT_OPTIONS, ...options };
  const id = `${o.slowQueryMs}|${o.nPlusOneThreshold}|${o.criticalPerTrace}`;
  let byOptions = cache.get(trace);
  if (!byOptions) cache.set(trace, (byOptions = new Map()));
  const hit = byOptions.get(id);
  if (hit) return hit;
  const facts = buildFacts(trace, o);
  byOptions.set(id, facts);
  return facts;
}
