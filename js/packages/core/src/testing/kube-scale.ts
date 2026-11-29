// A large synthetic Kubernetes window as MetricData: long-lived pods, many short CronJob pods, and k8s_cluster state.
import type { HubService } from "../hub.js";
import { KUBE } from "../infra/names.js";
import type { MetricData, MetricSeriesData } from "../metrics/from-rollups.js";
import type { MetricRow } from "../metrics/rollup.js";
import type { Attributes } from "../types.js";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 10, 28, 12);
const FROM = NOW - 24 * HOUR;

export interface KubeScale {
  nodes: number;
  deployments: number;
  /** Long-lived pods per Deployment. */
  replicas: number;
  cronJobs: number;
  /** Runs of each CronJob in the 24 h window; each run is one Job and one pod. */
  runsPerDay: number;
  containers: number;
}

interface Pod {
  ns: string;
  name: string;
  node: string;
  workload: Attributes;
  from: number;
  to: number;
  phase: number;
}

const rowOf = (firstMs: number, lastMs: number, firstV: number, lastV: number): MetricRow => ({ cnt: 10, vsum: lastV * 10, vmin: firstV, vmax: lastV, firstMs, firstV, lastMs, lastV, rateDelta: lastV - firstV, rateMs: lastMs - firstMs, hist: null });

const seriesOf = (id: number, name: string, attributes: Attributes, total: MetricRow): MetricSeriesData => ({ id: `p\u001fprod\u001f${id}`, name, service: "infrastructure", kind: "gauge", unit: "1", description: "", attributes, total, spark: null, line: null });

function podSeriesOf(p: Pod, containers: number, next: () => number): MetricSeriesData[] {
  const a: Attributes = { "k8s.cluster.name": "prod", "k8s.node.name": p.node, "k8s.namespace.name": p.ns, "k8s.pod.name": p.name, ...p.workload };
  const r = (v: number, w = v) => rowOf(p.from, p.to, v, w);
  const out = [seriesOf(next(), KUBE.podCpu[0], a, r(0.1)), seriesOf(next(), KUBE.podMem, a, r(2e8)), seriesOf(next(), KUBE.podPhase, a, r(p.phase))];
  for (const direction of ["receive", "transmit"]) out.push(seriesOf(next(), KUBE.podNet, { ...a, direction }, r(0, 1e6)));
  for (let c = 0; c < containers; c++) {
    const ca = { ...a, "k8s.container.name": `c${c}` };
    out.push(seriesOf(next(), KUBE.restarts, ca, r(0, c)), seriesOf(next(), KUBE.ready, ca, r(1)), seriesOf(next(), KUBE.memLimit, ca, r(5e8)), seriesOf(next(), KUBE.cpuLimit, ca, r(1)));
  }
  return out;
}

function podsOfScale(s: KubeScale): Pod[] {
  const node = (i: number) => `node-${i % s.nodes}`;
  const pods: Pod[] = [];
  for (let d = 0; d < s.deployments; d++)
    for (let r = 0; r < s.replicas; r++) pods.push({ ns: `ns${d % 5}`, name: `app${d}-abc-${r}`, node: node(d + r), workload: { "k8s.deployment.name": `app${d}` }, from: FROM, to: NOW, phase: 2 });
  const every = (24 * HOUR) / s.runsPerDay;
  for (let c = 0; c < s.cronJobs; c++)
    for (let k = 0; k < s.runsPerDay; k++) {
      const job = `cron${c}-${k}`;
      const from = FROM + k * every;
      pods.push({ ns: "jobs", name: `${job}-x`, node: node(c + k), workload: { "k8s.cronjob.name": `cron${c}`, "k8s.job.name": job }, from, to: Math.min(NOW, from + 60_000), phase: 3 });
    }
  return pods;
}

function stateSeriesOf(s: KubeScale, pods: readonly Pod[], next: () => number): MetricSeriesData[] {
  const out: MetricSeriesData[] = [];
  for (let n = 0; n < s.nodes; n++) {
    const a = { "k8s.cluster.name": "prod", "k8s.node.name": `node-${n}` };
    for (const name of [KUBE.nodeCpu[0], KUBE.nodeMem, KUBE.nodeReady, KUBE.nodeCpuAlloc, KUBE.nodeMemAlloc]) out.push(seriesOf(next(), name, a, rowOf(FROM, NOW, 1, 1)));
  }
  for (const p of pods.filter((x) => x.workload["k8s.job.name"])) {
    const a = { "k8s.cluster.name": "prod", "k8s.namespace.name": p.ns, "k8s.job.name": p.workload["k8s.job.name"]! };
    out.push(seriesOf(next(), KUBE.jobDesired, a, rowOf(p.from, p.to, 1, 1)), seriesOf(next(), KUBE.jobDone, a, rowOf(p.from, p.to, 0, 1)));
  }
  for (let d = 0; d < s.deployments; d++) {
    const a = { "k8s.cluster.name": "prod", "k8s.namespace.name": `ns${d % 5}`, "k8s.deployment.name": `app${d}` };
    out.push(seriesOf(next(), KUBE.deployDesired, a, rowOf(FROM, NOW, s.replicas, s.replicas)), seriesOf(next(), KUBE.deployAvailable, a, rowOf(FROM, NOW, s.replicas, s.replicas)));
  }
  return out;
}

/** The 24 h window's series for `s`, newest data at NOW. */
export function kubeScaleData(s: KubeScale, params: Record<string, string> = {}): MetricData {
  let id = 0;
  const next = () => id++;
  const pods = podsOfScale(s);
  const series = [...pods.flatMap((p) => podSeriesOf(p, s.containers, next)), ...stateSeriesOf(s, pods, next)];
  return { range: "24h", window: { from: FROM, to: NOW }, params, services: ["infrastructure"], series };
}

/** One service per Deployment, each in that Deployment's first pod. */
export function kubeScaleRegistry(s: KubeScale): HubService[] {
  return Array.from({ length: s.deployments }, (_, d) => ({ service: `app${d}`, environment: "prod", host: `app${d}-abc-0`, k8s: { namespace: `ns${d % 5}`, pod: `app${d}-abc-0` }, via: "otlp", firstSeenMs: NOW - HOUR, lastSeenMs: NOW, online: true }) as HubService);
}
