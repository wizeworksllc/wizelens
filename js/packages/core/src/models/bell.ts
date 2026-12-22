// The bell and the logo dot: the newest errors, insights, and security risks, picked by the database.
import type { SecurityTop } from "../scale/facts-security.js";
import type { ListNeed, PageContext, PageDef } from "../scale/needs.js";
import { DEFAULT_SLOW_MS, type Health } from "../health.js";
import type { ErrorEvent } from "../stats/errors.js";
import { insightGroupOf, type InsightHit } from "../stats/insights.js";
import type { RequestRow } from "../stats/requests.js";
import { hash53 } from "../loose.js";
import { exampleRows, groupNeed, listNeed, listOf, type Row } from "./read.js";

export interface BellNote {
  key: string;
  kind: "error" | "insight" | "security";
  title: string;
  detail: string;
  /** When it last happened. */
  timeMs: number;
  /** Times in the range. */
  count: number;
  /** The newest trace that had it. */
  traceId: string;
}

export interface BellModel {
  /** Newest first. */
  notes: BellNote[];
  /** The worst health of the last five minutes: a failed request, else a slow or refused one, else null. */
  health: Extract<Health, "critical" | "warning"> | null;
}

export const BELL_NOTES = 15;
/** Risks read before the ones that are not errors are left out. */
const RISKS = 50;
const RECENT_MS = 5 * 60_000;
/** A note shows one cut line. */
const DETAIL_MAX = 200;

const newest = (limit: number) => ({ top: true, order: { by: "lastMs" as const, desc: true, limit } });

/** One request of the last five minutes. */
const recentNeed = (ctx: PageContext, id: string, more: Partial<ListNeed>): ListNeed => listNeed(id, "requests", { from: ctx.now - RECENT_MS, to: ctx.now }, { limit: 1, ...more });

function errorNote({ key, agg }: Row): BellNote {
  const e = agg.top as ErrorEvent;
  return { key: `e|${key}`, kind: "error", title: `Error in ${e.endpoint}`, detail: e.message, timeMs: agg.lastMs, count: agg.n, traceId: e.traceId };
}

function insightNote({ key, agg }: Row): BellNote {
  const top = agg.top as Pick<InsightHit, "kind" | "shape" | "endpoint" | "traceId">;
  const summary = { kind: top.kind, shape: top.shape, occurrences: agg.n, count: agg.c[0] ?? 0, totalMs: agg.sum, lastSeenMs: agg.lastMs, exampleTraceId: top.traceId, endpoints: [top.endpoint] };
  return { key: `i|${key}`, kind: "insight", title: insightGroupOf(key, summary).title, detail: top.endpoint, timeMs: agg.lastMs, count: agg.n, traceId: top.traceId };
}

function riskNote({ key, agg }: Row): BellNote {
  const top = agg.top as SecurityTop;
  return { key: `s|${key}`, kind: "security", title: top.title, detail: top.endpoint, timeMs: agg.lastMs, count: agg.n, traceId: top.traceId };
}

/** A group's key can hold a whole query: the bell needs only a short id. */
const short = (n: BellNote): BellNote => ({ ...n, key: `${n.kind}|${hash53(n.key)}`, detail: n.detail.slice(0, DETAIL_MAX) });

const byNewest = (a: BellNote, b: BellNote) => b.timeMs - a.timeMs || (a.key < b.key ? -1 : 1);

/** The bell's notes over the range, and the logo dot. It takes no parameters: it shows every service. */
export const bellPage: PageDef<BellModel> = {
  needs: (ctx) => [
    groupNeed("bell.err", "err.g", "cur", newest(BELL_NOTES)),
    groupNeed("bell.ins", "ins", "cur", newest(BELL_NOTES)),
    groupNeed("bell.sec", "sec", "cur", newest(RISKS)),
    recentNeed(ctx, "bell.failed", { filter: { status: "failed" } }),
    recentNeed(ctx, "bell.refused", { filter: { status: "4xx" } }),
    recentNeed(ctx, "bell.slowest", { sort: { key: "duration", desc: true } }),
  ],
  model(d) {
    const risks = exampleRows(d, "bell.sec").filter((r) => (r.agg.top as SecurityTop).severity === "error");
    const notes = [...exampleRows(d, "bell.err").map(errorNote), ...exampleRows(d, "bell.ins").map(insightNote), ...risks.map(riskNote)];
    const slowest = listOf<RequestRow>(d, "bell.slowest").items[0];
    const warned = listOf(d, "bell.refused").items.length > 0 || (slowest?.durationMs ?? 0) >= DEFAULT_SLOW_MS;
    return { notes: notes.sort(byNewest).slice(0, BELL_NOTES).map(short), health: listOf(d, "bell.failed").items.length > 0 ? "critical" : warned ? "warning" : null };
  },
};
