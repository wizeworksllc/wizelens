// Insight groups from rollups: request insights (ins, ins.ep) plus route and component insights, like `insightGroups`.
import { type Agg } from "../scale/agg.js";
import { splitKey } from "../scale/kinds.js";
import type { Need, NeedResults, WindowRef } from "../scale/needs.js";
import { isWebAppName } from "../web-app.js";
import { compareInsights, type InsightGroup, insightGroupOf, type InsightHit } from "../stats/insights.js";
import { componentInsight, routeInsight } from "../stats/rendering.js";
import { byDesc, exampleRows, groupNeed, rowsOf } from "./read.js";
import { componentNeeds, componentRowsOf, routeNeeds, routeRowsOf } from "./render-rows.js";

/** "all" insights, or only the request ones (database and http). */
export type InsightScope = "all" | "requests";

const ids = (win: WindowRef) => ({ ins: `ig.${win}.ins`, ep: `ig.${win}.ins.ep` });

/** How much to read of each request insight: all of it, or only its totals, for counts and ranks (then `shownInsightNeeds` for the few on the page). */
export type InsightDetail = "all" | "totals";

/** Needs for the insight groups of one window. With a service, its request insights, and page insights only for the web app. */
export function insightNeeds(win: WindowRef, scope: InsightScope = "all", service?: string, detail: InsightDetail = "all"): Need[] {
  const id = ids(win);
  const one = service ? { service } : {};
  const requests = detail === "totals" ? [groupNeed(id.ins, "ins", win, one)] : [groupNeed(id.ins, "ins", win, { top: true, ...one }), groupNeed(id.ep, "ins.ep", win, one)];
  const pages = scope === "all" && (!service || isWebAppName(service));
  return pages ? [...requests, ...routeNeeds(win), ...componentNeeds(win)] : requests;
}

type InsightTop = Pick<InsightHit, "endpoint" | "traceId">;

/** Endpoints per insight group key, newest first. */
function endpointsByGroup(d: NeedResults, id: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { key } of [...rowsOf(d, id)].sort(byDesc((r) => r.agg.lastMs))) {
    const [group = "", endpoint = ""] = splitKey(key);
    out.set(group, [...(out.get(group) ?? []), endpoint]);
  }
  return out;
}

function requestGroup(key: string, a: Agg, endpoints: string[]): InsightGroup {
  const top = a.top as InsightTop | null;
  const cut = key.indexOf("|");
  const summary = { kind: key.slice(0, cut) as InsightHit["kind"], shape: key.slice(cut + 1), occurrences: a.n, count: a.c[0] ?? 0, totalMs: a.sum, lastSeenMs: a.lastMs, exampleTraceId: top?.traceId ?? "" };
  return insightGroupOf(key, { ...summary, endpoints: endpoints.length ? endpoints : [top?.endpoint ?? ""] });
}

/** Request insight groups, newest first (the order `insightGroups` meets them in). */
function requestGroups(d: NeedResults, win: WindowRef, detail: InsightDetail): InsightGroup[] {
  const id = ids(win);
  const endpoints = endpointsByGroup(d, id.ep);
  const rows = detail === "all" ? exampleRows(d, id.ins) : rowsOf(d, id.ins);
  return [...rows].sort(byDesc((r) => r.agg.lastMs)).map((r) => requestGroup(r.key, r.agg, endpoints.get(r.key) ?? []));
}

/** The insight groups of a window, most important first. */
export function insightGroupsOf(d: NeedResults, win: WindowRef, scope: InsightScope = "all", detail: InsightDetail = "all"): InsightGroup[] {
  const requests = requestGroups(d, win, detail);
  if (scope === "requests") return requests.sort(compareInsights);
  const routes = routeRowsOf(d, win).filter((r) => r.issue !== "none").map(routeInsight);
  const components = componentRowsOf(d, win).filter((c) => c.issues.length > 0).map(componentInsight);
  return [...requests, ...routes, ...components].sort(compareInsights);
}

const SHOWN = { ins: "ig.shown", ep: "ig.shown.ep" };

/** The follow-up read for insights picked by their totals: the newest example and the endpoints of each. */
export function shownInsightNeeds(picked: readonly InsightGroup[], service?: string): Need[] {
  const keys = picked.filter((g) => g.kind !== "render").map((g) => g.key);
  if (!keys.length) return [];
  const one = service ? { service } : {};
  return [groupNeed(SHOWN.ins, "ins", "cur", { top: true, filter: { keys }, ...one }), groupNeed(SHOWN.ep, "ins.ep", "cur", { filter: { heads: keys }, ...one })];
}

/** The picked insights with their example and endpoints. One without an example yet waits for the next load. */
export function shownInsights(d: NeedResults, picked: readonly InsightGroup[]): InsightGroup[] {
  const rows = new Map(exampleRows(d, SHOWN.ins).map((r) => [r.key, r.agg]));
  const endpoints = endpointsByGroup(d, SHOWN.ep);
  return picked.flatMap((g) => {
    if (g.kind === "render") return [g];
    const a = rows.get(g.key);
    return a ? [requestGroup(g.key, a, endpoints.get(g.key) ?? [])] : [];
  });
}
