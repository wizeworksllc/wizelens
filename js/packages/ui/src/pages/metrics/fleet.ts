// The services table: one column per runtime metric, with values that can be compared across services.
import { type MetricInfo, type MetricsModel, RUNTIME_METRICS, type RuntimeStat } from "@wizeworks/lens-core/internal";

export interface FleetCell {
  stat: RuntimeStat;
  /** The newest value and the trend in the column's unit; null and empty when this service sends another kind of unit. */
  value: number | null;
  values: (number | null)[];
}

export interface FleetColumn {
  key: string;
  label: string;
  unit: string;
  cells: Map<string, FleetCell>;
  /** The service with the highest newest value. */
  lead: string | null;
  max: number;
  /** The highest value is far above the usual one, so shading the cells tells services apart. */
  uneven: boolean;
  /** Few services send it, so its column is narrow and has no trends. */
  few: boolean;
}

export interface FleetSort {
  /** A column's key, or "service". */
  key: string;
  desc: boolean;
}

/** Units that measure the same thing: the unit to compare in, and what to multiply by. */
const SAME: Record<string, [string, number]> = { "s/s": ["1", 1], "%": ["1", 0.01], ms: ["s", 1e-3], us: ["s", 1e-6], "µs": ["s", 1e-6], ns: ["s", 1e-9] };
const scaleOf = (unit: string): [string, number] => SAME[unit] ?? [unit, 1];

/** The value most of the list has. */
function commonest(list: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const v of list) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

function cellOf(stat: RuntimeStat, unit: string): FleetCell {
  const [own, by] = scaleOf(stat.unit);
  if (own !== unit) return { stat, value: null, values: [] };
  return { stat, value: stat.last === null ? null : stat.last * by, values: stat.spark.map((v) => (v === null ? null : v * by)) };
}

function columnOf(key: string, label: string, stats: [string, RuntimeStat][], services: number): FleetColumn {
  const unit = commonest(stats.map(([, s]) => scaleOf(s.unit)[0]));
  const cells = new Map(stats.map(([service, s]) => [service, cellOf(s, unit)]));
  const known = [...cells].filter(([, c]) => c.value !== null).sort((a, b) => b[1].value! - a[1].value!);
  const max = known[0]?.[1].value ?? 0;
  const middle = known[Math.floor(known.length / 2)]?.[1].value ?? 0;
  return { key, label, unit, cells, lead: known[0]?.[0] ?? null, max, uneven: known.length > 2 && max > middle * 2, few: stats.length < services / 4 };
}

/** One column for each runtime metric that at least one service sends. */
export function columnsOf(runtime: MetricsModel["runtime"]): FleetColumn[] {
  return RUNTIME_METRICS.flatMap(({ key, label }) => {
    const stats = runtime.flatMap((r) => r.stats.filter((s) => s.key === key).map((s): [string, RuntimeStat] => [r.service, s]));
    return stats.length > 0 ? [columnOf(key, label, stats, runtime.length)] : [];
  });
}

/** The first bucket in which any service has a value: charts start there, so an hour of data is not a stub at the right edge of a day. */
export function firstBucket(runtime: MetricsModel["runtime"]): number {
  const firsts = runtime.flatMap((r) => r.stats.map((s) => s.spark.findIndex((v) => v !== null))).filter((i) => i >= 0);
  if (firsts.length === 0) return 0;
  // Keep two buckets or more, so there is a line to draw.
  return Math.max(0, Math.min(Math.min(...firsts), runtime[0]!.stats[0]!.spark.length - 2));
}

/** The same runtime metrics without the buckets before `from`. */
export const trimmed = (runtime: MetricsModel["runtime"], from: number): MetricsModel["runtime"] =>
  from === 0 ? runtime : runtime.map((r) => ({ ...r, stats: r.stats.map((s) => ({ ...s, spark: s.spark.slice(from) })) }));

/** The columns to chart on top: the ones most services send. The heap is part of the memory, so it comes last. */
export function chartedOf(columns: readonly FleetColumn[], count = 4): FleetColumn[] {
  const weight = (c: FleetColumn) => (c.key === "heap" ? 0 : c.cells.size);
  const kept = new Set([...columns].sort((a, b) => weight(b) - weight(a)).slice(0, count));
  return columns.filter((c) => kept.has(c));
}

/** Services in the order of a column. The ones without a value come last both ways. */
export function sortedServices(services: readonly string[], columns: readonly FleetColumn[], sort: FleetSort): string[] {
  const dir = sort.desc ? -1 : 1;
  const col = columns.find((c) => c.key === sort.key);
  if (!col) return [...services].sort((a, b) => a.localeCompare(b) * (sort.key === "service" ? dir : 1));
  const of = (s: string) => col.cells.get(s)?.value ?? null;
  return [...services].sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (x === null || y === null) return x === y ? a.localeCompare(b) : x === null ? 1 : -1;
    return (x - y) * dir || a.localeCompare(b);
  });
}

export type MetricGroup = MetricInfo["area"] | "kubernetes";

/** The heading a metric is listed under. The cluster's own numbers are not the app's own metrics. */
export const groupOf = (m: Pick<MetricInfo, "name" | "area">): MetricGroup => (m.area === "custom" && m.name.startsWith("k8s.") ? "kubernetes" : m.area);

/** Which half of the page shows: a chosen metric, or the services when any sends runtime metrics. */
export const viewOf = (metric: string | undefined, services: number): "services" | "metrics" => (!metric && services > 0 ? "services" : "metrics");
