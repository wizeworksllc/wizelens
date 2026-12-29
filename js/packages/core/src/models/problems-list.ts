// The Problems table: status, metric, cause, and text filters, then one sorted page.
import { ANOMALY_METRICS, overBy } from "../anomaly/baseline.js";
import { causeText } from "../anomaly/causes.js";
import type { Problem } from "../anomaly/problems.js";
import type { ModelParams } from "./input.js";
import { GROUP_PAGE_SIZE, type PageInfo, pagedRows, type SortValue } from "./paged.js";

/** Problems on a page when the whole ones are asked for (`details`). */
export const PROBLEMS_MAX = 50;

/** Parameters that only pick from the problems already found: changing one reads nothing more. */
export const PROBLEM_LIST_PARAMS = ["service", "status", "metric", "cause", "q", "page", "size", "sort", "details", "problem", "at", "focus"] as const;

/** Columns the table sorts by (sort=-start). Without one: ongoing first, then the newest. */
const PROBLEM_SORTS: Record<string, SortValue<Problem>> = {
  status: (p) => Number(p.ongoing),
  title: (p) => p.title.toLowerCase(),
  peak: (p) => (p.worst ? overBy(p.worst.peak) : 0),
  cause: (p) => p.cause?.kind ?? "",
  services: (p) => p.services.length,
  anomalies: (p) => p.anomalyCount,
  start: (p) => p.startMs,
  lasted: (p) => p.endMs - p.startMs,
};

const textOf = (p: Problem): string =>
  [p.title, ...p.services.map((s) => s.name), ...p.anomalies.map((a) => a.endpoint ?? ""), ...p.causes.map(causeText)].join("\n").toLowerCase();

/** Status (ongoing, over), metric, cause (or "none"), and text filters. "all", "", and unknown metrics mean no filter. */
function matches(p: Problem, params: ModelParams): boolean {
  if (params.status === "ongoing" && !p.ongoing) return false;
  if (params.status === "over" && p.ongoing) return false;
  const metric = ANOMALY_METRICS.find((m) => m === params.metric);
  if (metric && !p.metrics.includes(metric)) return false;
  if (params.cause && params.cause !== "all" && (p.cause?.kind ?? "none") !== params.cause) return false;
  const q = (params.q ?? "").trim().toLowerCase();
  return !q || textOf(p).includes(q);
}

/** What a row shows of a problem: 50 whole ones are close to a megabyte. */
const listed = (p: Problem): Problem => ({ ...p, anomalies: [], causes: p.cause ? [p.cause] : [] });

/** One page of the problems that match. */
export function problemRows(all: readonly Problem[], params: ModelParams): { problems: Problem[]; paging: PageInfo } {
  const visible = all.filter((p) => matches(p, params));
  const page = pagedRows(visible, params, "", params.details ? PROBLEMS_MAX : GROUP_PAGE_SIZE, PROBLEM_SORTS);
  return { problems: params.details ? page.rows : page.rows.map(listed), paging: page.paging };
}
