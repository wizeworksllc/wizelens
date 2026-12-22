// What the metrics page and metric alerts read: per-series rollup rows over the window and its page buckets.
import { isKept, type SeriesMode, spreadBucket, type Tier, TIERS } from "../scale/window.js";
import { bucketIndex, type TimeRange, type TimeWindow } from "../stats/common.js";
import type { Attributes } from "../types.js";
import { addMetricRow, type MetricRow, scaleMetricRow } from "./rollup.js";
import { type Buckets, displayOf, type MergedHistogram, mergeHistogram, type MetricDisplay } from "./series.js";
import type { MetricKind } from "./types.js";

export const METRIC_BUCKETS = 60;
export const METRIC_SPARK_BUCKETS = 24;
/** Rates and histograms in alerts are cut into this many parts, for "last", "max", and percentiles of a rate. */
export const METRIC_ALERT_PARTS = 10;

/** What a series is, from its newest point. `id` is unique in one answer. */
export interface MetricSeriesInfo {
  id: string;
  name: string;
  service: string;
  kind: MetricKind;
  unit: string;
  description: string;
  monotonic?: boolean;
  temporality?: "delta" | "cumulative";
  attributes: Attributes;
}

/** Rows per page bucket; null where the series has nothing. */
export type MetricRowBuckets = (MetricRow | null)[];

export interface MetricSeriesData extends MetricSeriesInfo {
  /** The whole window. */
  total: MetricRow;
  /** METRIC_SPARK_BUCKETS and METRIC_BUCKETS buckets; null when the page does not need them. */
  spark: MetricRowBuckets | null;
  line: MetricRowBuckets | null;
}

/** Per page bucket: the sum of the series' values, how many had one, and their histograms merged. */
export interface MetricGroupBuckets {
  sum: number[];
  count: number[];
  hists: (MergedHistogram | null)[];
}

/** Every series of one metric, service, and kind, as one row. Databases that can group send these, not each series. */
export interface MetricGroupData {
  name: string;
  service: string;
  kind: MetricKind;
  monotonic?: boolean;
  /** From the newest series. */
  unit: string;
  description: string;
  series: number;
  points: number;
  lastMs: number;
  /** The series' newest values added up. */
  lastSum: number;
  spark: MetricGroupBuckets;
  line: MetricGroupBuckets;
}

/** What the metrics page is computed from: the series with points in the window, after the service filter. */
export interface MetricData {
  range: TimeRange;
  window: TimeWindow;
  params: Readonly<Record<string, string>>;
  /** Every service with points in the window, before the service filter. */
  services: string[];
  /** With `groups`: only the chosen metric's series. */
  series: MetricSeriesData[];
  /** Every metric, already grouped by the database; without it the model groups `series` itself. */
  groups?: MetricGroupData[];
}

export interface MetricAlertSeries extends MetricSeriesInfo {
  total: MetricRow;
  parts: MetricRowBuckets;
  /** Gauge values for percentiles: points in memory, the finest bucket means in SQL. */
  values: number[];
}

/** What a metric alert reads: one metric's series over the rule's window. */
export interface MetricAlertData {
  window: TimeWindow;
  series: MetricAlertSeries[];
}

/** How rows reach page buckets: null places them by their own time; a tier places tier buckets by midpoint or overlap. */
export type MetricPlacement = { tier: Tier; mode: SeriesMode } | null;

export interface MetricPlace {
  index: number;
  share: number;
}

/** Page buckets of one tier bucket: the one holding its midpoint ("sql"), or every one it overlaps ("split"). */
export function placeMetricBucket(start: number, w: TimeWindow, n: number, plan: NonNullable<MetricPlacement>): MetricPlace[] {
  if (plan.mode === "split") return spreadBucket(start, plan.tier.ms, w, n);
  const mid = start + plan.tier.ms / 2;
  if (mid < w.from || mid >= w.to) return [];
  return [{ index: Math.min(n - 1, Math.floor((mid - w.from) / ((w.to - w.from) / n))), share: 1 }];
}

/** Page buckets of a row at `timeMs`. */
export function placeMetricRow(timeMs: number, w: TimeWindow, n: number, plan: MetricPlacement): MetricPlace[] {
  if (plan) return placeMetricBucket(Math.floor(timeMs / plan.tier.ms) * plan.tier.ms, w, n, plan);
  const i = bucketIndex(timeMs, w, n);
  return i < 0 ? [] : [{ index: i, share: 1 }];
}

/** Add a row into page buckets. */
export function addMetricPlaced(into: MetricRowBuckets, row: MetricRow, places: readonly MetricPlace[]): void {
  for (const { index, share } of places) into[index] = addMetricRow(into[index] ?? null, scaleMetricRow(row, share));
}

/** The finest tier that still keeps the window's start: its bucket means stand in for gauge values in alerts. */
export const metricFinestTier = (w: TimeWindow, now: number): Tier => TIERS.find((t) => isKept(t, w.from, now, Number.POSITIVE_INFINITY)) ?? TIERS.at(-1)!;

export const emptyMetricBuckets = (n: number): MetricRowBuckets => new Array<MetricRow | null>(n).fill(null);

const histAt = (r: MetricRow | null): MergedHistogram | null => (r?.hist && r.hist.count > 0 ? r.hist : null);

/** One value per bucket: the average of a value, the rate per second of a counter, or the histogram of the bucket. */
export function metricBucketsOf(display: MetricDisplay, rows: MetricRowBuckets | null, n: number): Buckets {
  const at = (i: number) => rows?.[i] ?? null;
  if (display === "percentiles") return { display, values: new Array(n).fill(null), hists: Array.from({ length: n }, (_, i) => histAt(at(i))) };
  const values = Array.from({ length: n }, (_, i) => {
    const r = at(i);
    if (!r) return null;
    if (display === "rate") return r.rateMs > 0 ? (r.rateDelta / r.rateMs) * 1000 : null;
    return r.cnt > 0 ? r.vsum / r.cnt : null;
  });
  return { display, values, hists: [] };
}

export const emptyGroupBuckets = (n: number): MetricGroupBuckets => ({ sum: new Array<number>(n).fill(0), count: new Array<number>(n).fill(0), hists: new Array<MergedHistogram | null>(n).fill(null) });

/** Add one series' buckets into a group's. */
function addSeries(into: MetricGroupBuckets, b: Buckets): void {
  b.values.forEach((v, i) => {
    if (v === null) return;
    into.sum[i]! += v;
    into.count[i]! += 1;
  });
  b.hists.forEach((h, i) => h && (into.hists[i] = mergeHistogram(into.hists[i] ?? null, h)));
}

const newGroup = (s: MetricSeriesData): MetricGroupData => ({
  name: s.name, service: s.service, kind: s.kind, ...(s.monotonic === undefined ? {} : { monotonic: s.monotonic }), unit: s.unit, description: s.description,
  series: 0, points: 0, lastMs: Number.NEGATIVE_INFINITY, lastSum: 0, spark: emptyGroupBuckets(METRIC_SPARK_BUCKETS), line: emptyGroupBuckets(METRIC_BUCKETS),
});

/** Series grouped in code, for hosts whose database does not group (in-app hosts, the hub, Postgres). */
export function metricGroupsOf(series: readonly MetricSeriesData[]): MetricGroupData[] {
  const out = new Map<string, MetricGroupData>();
  for (const s of series) {
    const display = displayOf(s);
    const key = JSON.stringify([s.name, s.service, s.kind, display]);
    const g = out.get(key) ?? newGroup(s);
    out.set(key, g);
    if (s.total.lastMs > g.lastMs) Object.assign(g, { lastMs: s.total.lastMs, unit: s.unit, description: s.description });
    g.series += 1;
    g.points += s.total.cnt;
    g.lastSum += s.total.lastV ?? 0;
    addSeries(g.spark, metricBucketsOf(display, s.spark, METRIC_SPARK_BUCKETS));
    addSeries(g.line, metricBucketsOf(display, s.line, METRIC_BUCKETS));
  }
  return [...out.values()];
}

/** Several groups as one: rates add up, values average over every series, histograms merge. */
export function mergeGroupBuckets(display: MetricDisplay, list: readonly MetricGroupBuckets[], n: number): Buckets {
  const at = (pick: (g: MetricGroupBuckets) => number) => list.reduce((t, g) => t + pick(g), 0);
  if (display === "percentiles") {
    const hists = Array.from({ length: n }, (_, i) => list.reduce<MergedHistogram | null>((m, g) => (g.hists[i] ? mergeHistogram(m, g.hists[i]!) : m), null));
    return { display, values: new Array(n).fill(null), hists };
  }
  const values = Array.from({ length: n }, (_, i) => {
    const count = at((g) => g.count[i]!);
    if (count === 0) return null;
    const sum = at((g) => g.sum[i]!);
    return display === "rate" ? sum : sum / count;
  });
  return { display, values, hists: [] };
}
