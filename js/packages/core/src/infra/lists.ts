// The tables of the Hosts and Kubernetes pages: text and choice filters, then one sorted page of each list.
import { GROUP_PAGE_SIZE, type PageInfo, pagedRows, type SortSpec, type SortValue } from "../models/paged.js";
import type { HostRow, HostsModel } from "./hosts.js";
import type { KubeModel } from "./kube.js";
import type { NodeRow, WorkloadRow } from "./kube-nodes.js";
import { isLive, type PodRow } from "./kube-pods.js";

type Params = Readonly<Record<string, string>>;

const LISTS = ["hosts", "pods", "workloads", "nodes"] as const;

/** Parameters that only pick from what was read: `podspage`, `podssize`, and `podssort` page the pods, and so on. */
export const INFRA_LIST_PARAMS: readonly string[] = ["ns", "workload", "service", "q", "phase", "gone", ...LISTS.flatMap((k) => ["page", "size", "sort"].map((p) => k + p))];

const BY_NAME: SortSpec = { key: "name", desc: false };
const num = (v: number | null): number => v ?? -1;

const HOST_SORTS: Record<string, SortValue<HostRow>> = {
  name: (h) => h.name,
  cpu: (h) => num(h.cpu),
  mem: (h) => num(h.mem),
  disk: (h) => num(h.disk),
  net: (h) => (h.netIn ?? 0) + (h.netOut ?? 0),
  services: (h) => h.services.length,
  node: (h) => Number(h.node),
  seen: (h) => h.lastSeenMs,
};

const POD_SORTS: Record<string, SortValue<PodRow>> = {
  name: (p) => p.name,
  ns: (p) => p.namespace,
  phase: (p) => p.phase,
  node: (p) => p.node,
  cpu: (p) => num(p.cpu),
  mem: (p) => num(p.memory),
  restarts: (p) => p.restarts,
  oom: (p) => p.oomKills,
  services: (p) => p.services.length,
};

const WORKLOAD_SORTS: Record<string, SortValue<WorkloadRow>> = {
  name: (w) => w.name,
  kind: (w) => w.kind,
  ns: (w) => w.namespace,
  ready: (w) => (w.desired ? (w.ready ?? 0) / w.desired : 1),
  pods: (w) => w.pods,
  pending: (w) => w.pending,
  restarts: (w) => w.restartsNew,
  oom: (w) => w.oomKills,
};

const NODE_SORTS: Record<string, SortValue<NodeRow>> = {
  name: (n) => n.name,
  ready: (n) => (n.ready === null ? -1 : Number(n.ready)),
  cpu: (n) => num(n.cpu),
  mem: (n) => num(n.memory),
  pods: (n) => n.pods,
  pending: (n) => n.pending,
  restarts: (n) => n.restartsNew,
  host: (n) => Number(n.host),
  seen: (n) => n.lastSeenMs,
};

/** One page of hosts, as the dashboard shows it. */
export interface HostsPage extends HostsModel {
  paging: PageInfo;
}

export function hostsPageOf(m: HostsModel, p: Params): HostsPage {
  const page = pagedRows(m.hosts, p, "hosts", GROUP_PAGE_SIZE, HOST_SORTS, BY_NAME);
  return { ...m, hosts: page.rows, paging: page.paging };
}

/** One page of each Kubernetes list. On a node's page the pods are the node's own. */
export interface KubePage extends KubeModel {
  paging: { pods: PageInfo; workloads: PageInfo; nodes: PageInfo };
  /** Pods the filters keep that stopped reporting; listed only with `gone=1`. */
  gone: number;
}

export function kubePageOf(m: KubeModel, p: Params): KubePage {
  const q = (p.q ?? "").trim().toLowerCase();
  const has = (...texts: string[]) => !q || texts.some((t) => t.toLowerCase().includes(q));
  const mine = m.node ? m.node.pods : m.pods;
  const listed = mine.filter((x) => (p.gone === "1" || isLive(x)) && (!p.phase || x.phase === p.phase));
  const pods = pagedRows(listed, p, "pods", GROUP_PAGE_SIZE, POD_SORTS, BY_NAME);
  const workloads = pagedRows(m.workloads.filter((w) => has(w.key)), p, "workloads", GROUP_PAGE_SIZE, WORKLOAD_SORTS, BY_NAME);
  const nodes = pagedRows(m.nodes.filter((n) => has(n.name, n.cluster)), p, "nodes", GROUP_PAGE_SIZE, NODE_SORTS, BY_NAME);
  return {
    ...m,
    pods: pods.rows,
    workloads: workloads.rows,
    nodes: nodes.rows,
    node: m.node && { ...m.node, pods: [] },
    paging: { pods: pods.paging, workloads: workloads.paging, nodes: nodes.paging },
    gone: mine.filter((x) => !isLive(x)).length,
  };
}
