import type { HostRow, HostsPage, KubePage, NodeRow, PodRow, WorkloadRow } from "@wizeworks/lens-core/internal";
import { type CsvColumns, isoTime, toCsv } from "../../data/csv";
import { useRange } from "../../data/host";
import { type InfraPage, loadInfraModel } from "../../data/infra";
import { CsvButton, EXPORT_MAX } from "../../ui/ExportButton";

const HOSTS: CsvColumns<HostRow> = [
  ["host", (h) => h.name],
  ["cpu_share", (h) => h.cpu ?? ""],
  ["memory_share", (h) => h.mem ?? ""],
  ["disk_share", (h) => h.disk ?? ""],
  ["network_in_bytes_per_s", (h) => h.netIn ?? ""],
  ["network_out_bytes_per_s", (h) => h.netOut ?? ""],
  ["services", (h) => h.services.join(" ")],
  ["last_seen", (h) => isoTime(h.lastSeenMs)],
];

const PODS: CsvColumns<PodRow> = [
  ["pod", (p) => p.name],
  ["namespace", (p) => p.namespace],
  ["phase", (p) => p.phase],
  ["node", (p) => p.node],
  ["workload", (p) => p.workload],
  ["cpu_cores", (p) => p.cpu ?? ""],
  ["memory_bytes", (p) => p.memory ?? ""],
  ["restarts", (p) => p.restarts],
  ["restarts_in_range", (p) => p.restartsNew],
  ["oom_killed", (p) => p.oomKills],
  ["services", (p) => p.services.join(" ")],
  ["last_seen", (p) => isoTime(p.lastSeenMs)],
];

const WORKLOADS: CsvColumns<WorkloadRow> = [
  ["workload", (w) => w.name],
  ["kind", (w) => w.kind],
  ["namespace", (w) => w.namespace],
  ["ready", (w) => w.ready ?? ""],
  ["desired", (w) => w.desired ?? ""],
  ["pods", (w) => w.pods],
  ["pending", (w) => w.pending],
  ["restarts_in_range", (w) => w.restartsNew],
  ["oom_killed", (w) => w.oomKills],
];

const NODES: CsvColumns<NodeRow> = [
  ["node", (n) => n.name],
  ["cluster", (n) => n.cluster],
  ["ready", (n) => (n.ready === null ? "" : String(n.ready))],
  ["cpu_cores", (n) => n.cpu ?? ""],
  ["cpu_allocatable", (n) => n.cpuAlloc ?? ""],
  ["memory_bytes", (n) => n.memory ?? ""],
  ["memory_allocatable", (n) => n.memAlloc ?? ""],
  ["pods", (n) => n.pods],
  ["pending", (n) => n.pending],
  ["restarts_in_range", (n) => n.restartsNew],
  ["last_seen", (n) => isoTime(n.lastSeenMs)],
];

const CSV = {
  hosts: (m: HostsPage | KubePage) => toCsv(HOSTS, (m as HostsPage).hosts),
  pods: (m: HostsPage | KubePage) => toCsv(PODS, (m as KubePage).pods),
  workloads: (m: HostsPage | KubePage) => toCsv(WORKLOADS, (m as KubePage).workloads),
  nodes: (m: HostsPage | KubePage) => toCsv(NODES, (m as KubePage).nodes),
} as const;

/** Downloads one infrastructure list, with its filters and sort. */
export function InfraExport({ page, list, params }: { page: InfraPage; list: keyof typeof CSV; params: Record<string, string | undefined> }) {
  const [range] = useRange();
  const load = async () => CSV[list](await loadInfraModel(page, { ...params, [`${list}page`]: "1", [`${list}size`]: String(EXPORT_MAX) }, range));
  return <CsvButton name={list} load={load} />;
}
