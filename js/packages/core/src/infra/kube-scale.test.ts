import { describe, expect, it } from "vitest";
import { type KubeScale, kubeScaleData, kubeScaleRegistry } from "../testing/kube-scale.js";
import { kubeModelOf } from "./kube.js";
import { isLive, type PodRow } from "./kube-pods.js";

const SMALL: KubeScale = { nodes: 4, deployments: 12, replicas: 3, cronJobs: 5, runsPerDay: 96, containers: 3 };
// 17,400 pods, most of them finished CronJob runs: the old per-workload scan took about 14 s here.
const LARGE: KubeScale = { nodes: 3, deployments: 40, replicas: 3, cronJobs: 6, runsPerDay: 2880, containers: 2 };

const sum = (list: readonly PodRow[], f: (p: PodRow) => number) => list.reduce((t, p) => t + f(p), 0);

describe("kubernetes page at scale", () => {
  it("counts each node's and workload's live pods as a scan of every pod does", () => {
    const m = kubeModelOf(kubeScaleData(SMALL), kubeScaleRegistry(SMALL));
    const live = m.pods.filter(isLive);
    expect(m.workloads.length).toBeGreaterThan(400);
    expect(live.length).toBeLessThan(m.pods.length);
    for (const w of m.workloads) {
      const mine = live.filter((p) => `${p.namespace}/${p.workload}` === w.key);
      expect([w.pods, w.pending, w.restartsNew, w.oomKills]).toEqual([mine.length, mine.filter((p) => p.phase === "Pending").length, sum(mine, (p) => p.restartsNew), sum(mine, (p) => p.oomKills)]);
    }
    for (const n of m.nodes) {
      const mine = live.filter((p) => p.node === n.name);
      expect([n.pods, n.pending, n.restartsNew]).toEqual([mine.length, mine.filter((p) => p.phase === "Pending").length, sum(mine, (p) => p.restartsNew)]);
    }
  });

  it("builds a day of a busy cluster without blocking the server", () => {
    const d = kubeScaleData(LARGE);
    const registry = kubeScaleRegistry(LARGE);
    const t = performance.now();
    const m = kubeModelOf(d, registry);
    expect(performance.now() - t).toBeLessThan(5_000);
    expect(m.pods).toHaveLength(17_400);
  });
});
