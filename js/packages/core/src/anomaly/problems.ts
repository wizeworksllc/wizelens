// Problems: anomalies that start close together on services joined in the call map, as one problem with a suspected cause.
import type { ServiceKind } from "../stats/services.js";
import { type AnomalyMetric, overBy, type Verdict } from "./baseline.js";
import { type CallMap, type CauseInputs, causesOf, type SuspectedCause } from "./causes.js";
import type { Anomaly } from "./detect.js";

/** Anomalies kept on one problem; the rest are counted. */
export const PROBLEM_ANOMALIES_MAX = 20;
/** Anomalies grouped at most; the newest are dropped past this, so a broken baseline cannot stall a page. */
const ANOMALIES_MAX = 2000;

export const ANOMALY_LABEL: Record<AnomalyMetric, string> = { error_rate: "Error rate", p95_ms: "p95 duration", requests: "Traffic" };

export interface ProblemService {
  row: string;
  name: string;
  kind: ServiceKind;
}

export interface Problem {
  id: string;
  title: string;
  /** The metric of the first anomaly. */
  metric: AnomalyMetric;
  /** Every metric above normal in it. */
  metrics: AnomalyMetric[];
  /** The anomaly furthest over normal: where, and by how much. */
  worst: { metric: AnomalyMetric; name: string; endpoint: string | null; peak: Verdict } | null;
  startMs: number;
  endMs: number;
  ongoing: boolean;
  services: ProblemService[];
  /** Furthest over normal first, at most 20. */
  anomalies: Anomaly[];
  anomalyCount: number;
  /** The most telling suspected cause, or null when nothing stands out. */
  cause: SuspectedCause | null;
  causes: SuspectedCause[];
}

const linked = (a: Anomaly, b: Anomaly, map: CallMap) => a.name === b.name || map.calls(a.name, b.name) || map.calls(b.name, a.name);
const overlap = (a: Anomaly, b: Anomaly) => a.startMs <= b.endMs && b.startMs <= a.endMs;

/** Groups of anomalies: two join when they overlap in time, start within `nearMs`, and are on the same or calling services. A group's starts span at most `nearMs`. */
export function groupAnomalies(anomalies: readonly Anomaly[], map: CallMap, nearMs: number): Anomaly[][] {
  const list = [...anomalies.slice(0, ANOMALIES_MAX)].sort((a, b) => a.startMs - b.startMs);
  const parent = list.map((_, i) => i);
  const first = list.map((a) => a.startMs);
  const last = list.map((a) => a.startMs);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  const join = (i: number, j: number) => {
    const [a, b] = [find(i), find(j)];
    if (a === b || Math.max(last[a]!, last[b]!) - Math.min(first[a]!, first[b]!) > nearMs) return;
    parent[b] = a;
    [first[a], last[a]] = [Math.min(first[a]!, first[b]!), Math.max(last[a]!, last[b]!)];
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length && list[j]!.startMs - list[i]!.startMs <= nearMs; j++) {
      if (overlap(list[i]!, list[j]!) && linked(list[i]!, list[j]!, map)) join(i, j);
    }
  }
  const groups = new Map<number, Anomaly[]>();
  list.forEach((a, i) => groups.get(find(i))?.push(a) ?? groups.set(find(i), [a]));
  return [...groups.values()];
}

/** FNV-1a, in base 36: a short id that is the same on every host for the same data. */
function hashId(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

function servicesOf(group: readonly Anomaly[]): ProblemService[] {
  const seen = new Map<string, ProblemService>();
  for (const a of group) if (!seen.has(a.row)) seen.set(a.row, { row: a.row, name: a.name, kind: a.kind });
  return [...seen.values()];
}

/** The service a problem is named after: the one its cause points at, else where it started. */
function rootOf(cause: SuspectedCause | null, first: Anomaly): string {
  if (!cause) return first.name;
  return cause.kind === "query" ? cause.database : cause.service;
}

/** "p95 duration above normal on pay and 2 more": the root's worst metric. */
function titleOf(group: readonly Anomaly[], root: string, names: number): string {
  const onRoot = group.filter((a) => a.name === root);
  const worst = [...(onRoot.length ? onRoot : group)].sort((a, b) => overBy(b.peak) - overBy(a.peak))[0]!;
  const more = names > 1 ? ` and ${names - 1} more` : "";
  return `${ANOMALY_LABEL[worst.metric]} above normal on ${root}${more}`;
}

/** One problem from a group of anomalies (earliest first). `scope` (the projects read) keeps ids apart across projects. */
export function problemOf(group: readonly Anomaly[], inp: CauseInputs, scope = ""): Problem {
  const first = group[0]!;
  const startMs = first.startMs;
  const endMs = Math.max(...group.map((a) => a.endMs));
  const causes = causesOf({ startMs, endMs, anomalies: group }, inp);
  const cause = causes[0] ?? null;
  const services = servicesOf(group);
  const names = new Set(services.map((s) => s.name)).size;
  const ranked = [...group].sort((a, b) => overBy(b.peak) - overBy(a.peak) || a.startMs - b.startMs);
  const top = ranked[0]!;
  return {
    id: hashId(`${scope}|${first.row}|${first.metric}|${startMs}`),
    title: titleOf(group, rootOf(cause, first), names),
    metric: first.metric,
    metrics: [...new Set(group.map((a) => a.metric))].sort(),
    worst: { metric: top.metric, name: top.name, endpoint: top.endpoint, peak: top.peak },
    startMs,
    endMs,
    ongoing: group.some((a) => a.ongoing),
    services,
    anomalies: ranked.slice(0, PROBLEM_ANOMALIES_MAX),
    anomalyCount: group.length,
    cause,
    causes,
  };
}

/** Problems from anomalies: ongoing ones first, then the newest. */
export function problemsOf(anomalies: readonly Anomaly[], inp: CauseInputs, scope = ""): Problem[] {
  const problems = groupAnomalies(anomalies, inp.map, inp.nearMs).map((g) => problemOf(g, inp, scope));
  return problems.sort((a, b) => Number(b.ongoing) - Number(a.ongoing) || b.startMs - a.startMs || (a.id < b.id ? -1 : 1));
}
