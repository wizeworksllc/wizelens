// The Problems page: services and endpoints above their normal, grouped into problems with a suspected cause.
import { DEFAULT_SPREADS, isSensitivity, MIN_SAMPLES, SENSITIVITY, type Sensitivity } from "../anomaly/baseline.js";
import { callMapOf } from "../anomaly/causes.js";
import { detectAnomalies } from "../anomaly/detect.js";
import { type Problem, problemsOf } from "../anomaly/problems.js";
import { type BaselineMode, baselineModeOf } from "../anomaly/shifts.js";
import type { ServiceRowInfo } from "../scale/facts-services.js";
import type { ListDef } from "../scale/list-def.js";
import type { PageData, PageDef } from "../scale/needs.js";
import { bucketStarts } from "../stats/common.js";
import { isClusterDependency } from "../stats/in-cluster.js";
import { type ModelMeta, type ModelParams, metaOf } from "./input.js";
import type { PageInfo } from "./paged.js";
import { PROBLEM_LIST_PARAMS, problemRows } from "./problems-list.js";
import { errorsOf, keyBucketsOf, problemFollowUp, problemGrid, problemNeeds, samplesOf, versionsSeenOf } from "./problems-read.js";
import { rowsOf } from "./read.js";
import { edgesOfRows, serviceRowsId } from "./service-rows.js";

/** Anomalies at most this far apart (or two buckets, if longer) can be one problem. */
export const PROBLEM_NEAR_MS = 15 * 60_000;

export interface ProblemsModel {
  meta: ModelMeta;
  /** What "normal" is read from: the same hour in earlier weeks (or days), and how many of them had data. Learning until two do. */
  baseline: { mode: BaselineMode; samples: number; learning: boolean };
  sensitivity: Sensitivity;
  starts: number[];
  bucketMs: number;
  /** One page of the problems that match the filters. Without the `details` parameter they come without anomalies and with their main cause only: `selected` has all. */
  problems: Problem[];
  paging: PageInfo;
  /** Problems before the table's filters. */
  total: number;
  ongoing: number;
  anomalies: number;
  /** Services in any problem. */
  services: number;
  /** The problem named by `problem`, or found by `at` (and `focus`). */
  selected: Problem | null;
}

const sensitivityOf = (v: string | undefined): Sensitivity => (isSensitivity(v) ? v : "medium");

/** True when a Services row of the problem has this key or name. */
const involves = (p: Problem, who: string) => p.services.some((s) => s.row === who || s.name === who);

/** The problem by id; else the one nearest `at` that has the `focus` service (a row key or name), within two near spans. */
export function findProblem(problems: readonly Problem[], params: Readonly<Record<string, string>>, nearMs: number): Problem | null {
  const byId = params.problem ? problems.find((p) => p.id === params.problem) : undefined;
  if (byId) return byId;
  const at = Number(params.at);
  if (!params.at || !Number.isFinite(at)) return null;
  const wanted = params.focus;
  const gap = (p: Problem) => (at < p.startMs ? p.startMs - at : at > p.endMs ? at - p.endMs : 0);
  const fits = problems.filter((p) => (!wanted || involves(p, wanted)) && gap(p) <= 2 * nearMs);
  return fits.sort((a, b) => gap(a) - gap(b) || b.startMs - a.startMs)[0] ?? null;
}

function rowInfoOf(d: PageData): (row: string) => ServiceRowInfo | null {
  const map = new Map(rowsOf(d, serviceRowsId("cur")).map((r) => [r.key, r.agg.top as ServiceRowInfo | null]));
  return (row) => {
    const info = map.get(row) ?? null;
    return isClusterDependency(info) ? null : info;
  };
}

/** Every problem in the range, whole: what the table and one opened problem are picked from. */
interface ProblemsFound extends Pick<ProblemsModel, "meta" | "baseline" | "sensitivity" | "starts" | "bucketMs"> {
  nearMs: number;
  found: Problem[];
}

function problemsFound(d: PageData): ProblemsFound {
  const mode = baselineModeOf(d);
  const { window, buckets, bucketMs } = problemGrid(d);
  const starts = bucketStarts(window, buckets);
  const sensitivity = sensitivityOf(d.params.sensitivity);
  const spreads = SENSITIVITY[sensitivity] ?? DEFAULT_SPREADS;
  const anomalies = detectAnomalies(keyBucketsOf(d, mode), { starts, bucketMs, spreads, rowInfo: rowInfoOf(d) });
  const nearMs = Math.max(2 * bucketMs, PROBLEM_NEAR_MS);
  const found = problemsOf(anomalies, { versions: versionsSeenOf(d), errors: errorsOf(d, d), map: callMapOf(edgesOfRows(d)), nearMs, bucketMs }, d.options.scope);
  const samples = samplesOf(d, mode);
  return { meta: metaOf(d), baseline: { mode, samples, learning: samples < MIN_SAMPLES }, sensitivity, starts, bucketMs, nearMs, found };
}

function problemsView({ found, nearMs, ...shared }: ProblemsFound, params: ModelParams): ProblemsModel {
  // The chosen service (the top bar filter) keeps the problems it is part of.
  const all = params.service ? found.filter((p) => involves(p, params.service!)) : found;
  return {
    ...shared,
    ...problemRows(all, params),
    total: all.length,
    ongoing: all.filter((p) => p.ongoing).length,
    anomalies: all.reduce((t, p) => t + p.anomalyCount, 0),
    services: new Set(all.flatMap((p) => p.services.map((s) => s.row))).size,
    selected: findProblem(found, params, nearMs),
  };
}

const list: ListDef<ProblemsModel> = { params: PROBLEM_LIST_PARAMS, base: problemsFound, view: (base, params) => problemsView(base as ProblemsFound, params) };

/** The Problems page. Params: service (the chosen service), sensitivity (high, medium, low), the table's status, metric, cause, q, page, size, and sort, details (1: whole problems in the list), and from a link problem (an id), at (ms), and focus (a service). */
export const problemsPage: PageDef<ProblemsModel> = {
  needs: () => problemNeeds(),
  followUp: problemFollowUp,
  model: (d) => problemsView(problemsFound(d), d.params),
  list,
};
