import { describe, expect, it } from "vitest";
import { INFRA_REGISTRY, infraScenario } from "../testing/infra-scenario.js";
import { METRIC_NOW } from "../testing/metric-scenario.js";
import { infraDataOf } from "./data.js";
import { type HostsPage, hostsPageOf, type KubePage } from "./lists.js";
import { infraFound, infraPageOf, infraReadParams } from "./pages.js";

const points = infraScenario("1h");
/** A page as a host answers it: read with the reading parameters only, then picked from. */
function page(name: "hosts" | "kubernetes", params: Record<string, string> = {}) {
  const data = infraDataOf(points, "1h", METRIC_NOW, infraReadParams(params));
  return infraPageOf(infraFound(name, data, INFRA_REGISTRY), params);
}
const hosts = (p?: Record<string, string>) => page("hosts", p) as HostsPage;
const kube = (p?: Record<string, string>) => page("kubernetes", p) as KubePage;

describe("infrastructure lists", () => {
  it("sorts and pages hosts, and counts only the hosts that match", () => {
    expect(hosts().hosts.map((h) => h.name)).toEqual(["node-a", "node-b"]);
    expect(hosts({ hostssort: "-name" }).hosts.map((h) => h.name)).toEqual(["node-b", "node-a"]);
    const all = hosts();
    const many = { ...all, hosts: Array.from({ length: 7 }, (_, i) => ({ ...all.hosts[0]!, name: `h${i}` })) };
    const second = hostsPageOf(many, { hostssize: "5", hostspage: "2" });
    expect(second.hosts.map((h) => h.name)).toEqual(["h5", "h6"]);
    expect(second.paging).toMatchObject({ key: "hosts", total: 7, page: 2, size: 5 });
    expect(hosts({ q: "billing" }).summary.hosts).toBe(1);
  });

  it("hides gone pods until asked, and filters by phase", () => {
    const m = kube();
    expect(m.gone).toBe(1);
    expect(m.pods.map((p) => p.name)).not.toContain("api-7d9f-old");
    expect(kube({ gone: "1" }).paging.pods.total).toBe(m.paging.pods.total + 1);
    expect(kube({ phase: "Pending" }).pods.map((p) => p.name)).toEqual(["worker-5c4-xyz"]);
  });

  it("searches the workloads and nodes too, and keeps the counts over the pods", () => {
    expect(kube({ q: "worker" }).workloads.map((w) => w.name)).toEqual(["worker"]);
    expect(kube({ q: "node-b" }).nodes.map((n) => n.name)).toEqual(["node-b"]);
    expect(kube({ ns: "other" }).workloads).toEqual([]);
    expect(kube({ podssize: "5" }).summary).toEqual(kube().summary);
  });

  it("lists a node's own pods on its page, once", () => {
    const m = kube({ node: "node-b", podssort: "-name" });
    expect(m.pods.map((p) => p.name)).toEqual(["db-0", "api-7d9f-def"]);
    expect(m.node?.pods).toEqual([]);
    expect(m.node?.cpu.some((v) => v !== null)).toBe(true);
  });
});
