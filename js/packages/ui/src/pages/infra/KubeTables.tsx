import type { KubePage, NodeRow, PageInfo, PodRow, WorkloadRow } from "@wizeworks/lens-core/internal";
import { fmtAgo, fmtCount } from "../../format";
import { setQuery, useRoute } from "../../routes";
import { Badge, DotText, type Tone } from "../../ui/Badges";
import { Check } from "../../ui/Field";
import { Empty } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";
import { DASH, fmtBytes, fmtCores, UsageBar } from "./infraParts";
import { hostHref, nodeHref, podHref, serviceHref, workloadHref } from "./links";

const PHASE_TONE: Record<string, Tone> = { Running: "success", Pending: "warning", Failed: "danger", Succeeded: "neutral", Unknown: "neutral" };
const share = (used: number | null, total: number | null) => (used !== null && total ? used / total : null);
const count = (n: number, bad = false) => (n > 0 ? <strong className={bad ? "wl-text-error" : undefined}>{fmtCount(n)}</strong> : <span className="wl-muted">0</span>);

export function Phase({ phase }: { phase: string }) {
  return phase ? <DotText tone={PHASE_TONE[phase] ?? "neutral"}>{phase}</DotText> : <span className="wl-muted">Unknown</span>;
}

const NODE_COLUMNS = (now: number): Column<NodeRow>[] => [
  { key: "name", header: "Node", cell: (n) => <a href={nodeHref(n.name)}><strong>{n.name}</strong></a>, sort: true },
  { key: "ready", header: "Status", cell: (n) => (n.ready === null ? <span className="wl-muted">{DASH}</span> : <DotText tone={n.ready ? "success" : "danger"}>{n.ready ? "Ready" : "Not ready"}</DotText>), sort: true },
  { key: "cpu", header: "CPU", cell: (n) => <UsageBar share={share(n.cpu, n.cpuAlloc)} text={fmtCores(n.cpu)} of="allocatable" />, sort: true },
  { key: "mem", header: "Memory", cell: (n) => <UsageBar share={share(n.memory, n.memAlloc)} text={fmtBytes(n.memory)} of="allocatable" />, sort: true },
  { key: "pods", header: "Pods", cell: (n) => fmtCount(n.pods), num: true, sort: true },
  { key: "pending", header: "Pending", cell: (n) => count(n.pending, true), num: true, sort: true, className: "wl-hide-sm" },
  { key: "restarts", header: "Restarts", cell: (n) => count(n.restartsNew, true), num: true, sort: true, className: "wl-hide-sm" },
  { key: "host", header: "Host", cell: (n) => (n.host ? <a href={hostHref(n.name)}>Host page</a> : <span className="wl-muted">{DASH}</span>), sort: true, className: "wl-hide-sm" },
  { key: "seen", header: "Last seen", cell: (n) => fmtAgo(n.lastSeenMs, now), sort: true, className: "wl-hide-sm" },
];

export function NodesTable({ rows, info, now }: { rows: NodeRow[]; info: PageInfo; now: number }) {
  return <Table served={{ info, noun: "nodes" }} columns={NODE_COLUMNS(now)} rows={rows} rowKey={(n) => n.name} empty={<Empty title="No nodes">kubeletstats sends nothing yet.</Empty>} />;
}

const WORKLOAD_COLUMNS: Column<WorkloadRow>[] = [
  { key: "name", header: "Workload", cell: (w) => <a href={workloadHref(w.key)}><strong>{w.name}</strong></a>, sort: true },
  { key: "kind", header: "Kind", cell: (w) => <Badge tone="neutral">{w.kind}</Badge>, sort: true },
  { key: "ns", header: "Namespace", cell: (w) => w.namespace || DASH, sort: true, className: "wl-hide-sm" },
  {
    key: "ready",
    header: "Ready",
    cell: (w) => (w.desired === null ? <span className="wl-muted">{DASH}</span> : <span className={(w.ready ?? 0) < w.desired ? "wl-text-error" : undefined}>{`${fmtCount(w.ready)} of ${fmtCount(w.desired)}`}</span>),
    sort: true,
  },
  { key: "pods", header: "Pods", cell: (w) => fmtCount(w.pods), num: true, sort: true },
  { key: "pending", header: "Pending", cell: (w) => count(w.pending, true), num: true, sort: true },
  { key: "restarts", header: "Restarts", cell: (w) => count(w.restartsNew, true), num: true, sort: true },
  { key: "oom", header: "OOM Killed", cell: (w) => count(w.oomKills, true), num: true, sort: true },
];

export function WorkloadsTable({ rows, info }: { rows: WorkloadRow[]; info: PageInfo }) {
  return <Table served={{ info, noun: "workloads" }} columns={WORKLOAD_COLUMNS} rows={rows} rowKey={(w) => w.key} empty={<Empty title="No workloads">k8s_cluster sends nothing yet, or no pod names its workload.</Empty>} />;
}

const POD_COLUMNS: Column<PodRow>[] = [
  { key: "name", header: "Pod", cell: (p) => <a href={podHref(p.namespace, p.name)}><strong>{p.name}</strong></a>, sort: true },
  { key: "ns", header: "Namespace", cell: (p) => p.namespace || DASH, sort: true, className: "wl-hide-sm" },
  { key: "phase", header: "Phase", cell: (p) => <Phase phase={p.phase} />, sort: true },
  { key: "node", header: "Node", cell: (p) => (p.node ? <a href={nodeHref(p.node)}>{p.node}</a> : <span className="wl-muted">{DASH}</span>), sort: true, className: "wl-hide-sm" },
  { key: "cpu", header: "CPU", cell: (p) => fmtCores(p.cpu), num: true, sort: true },
  { key: "mem", header: "Memory", cell: (p) => <UsageBar share={share(p.memory, p.memLimit)} text={fmtBytes(p.memory)} of="the limit" />, sort: true },
  { key: "restarts", header: "Restarts", cell: (p) => (p.restartsNew > 0 ? <strong className="wl-text-error">{`${fmtCount(p.restarts)} (+${fmtCount(p.restartsNew)})`}</strong> : fmtCount(p.restarts)), num: true, sort: true },
  { key: "oom", header: "OOM Killed", cell: (p) => count(p.oomKills, true), num: true, sort: true, className: "wl-hide-sm" },
  {
    key: "services",
    header: "Services",
    cell: (p) => (p.services.length ? <span className="wl-infra-chips">{p.services.map((s) => <a key={s} className="wl-infra-chip" href={serviceHref(s)}>{s}</a>)}</span> : <span className="wl-muted">{DASH}</span>),
    sort: true,
    className: "wl-hide-sm",
  },
];

/** One page of the pods that still run, as the Pods card counts them, with a box to list the gone ones too. On a node's page the Node column goes. */
export function PodsTable({ m, empty = "No pods match these filters.", onNode = false }: { m: Pick<KubePage, "pods" | "paging" | "gone">; empty?: string; onNode?: boolean }) {
  const withGone = useRoute().query.get("gone") === "1";
  const columns = onNode ? POD_COLUMNS.filter((c) => c.key !== "node") : POD_COLUMNS;
  return (
    <>
      {m.gone > 0 && (
        <div className="wl-table-note">
          <Check label={`Also show ${fmtCount(m.gone)} gone ${m.gone === 1 ? "pod" : "pods"} (stopped reporting in this range)`} checked={withGone} onChange={(e) => setQuery({ gone: e.target.checked ? "1" : null, podspage: null })} />
        </div>
      )}
      <Table served={{ info: m.paging.pods, noun: "pods" }} columns={columns} rows={m.pods} rowKey={(p) => p.key} empty={<Empty title="No pods">{empty}</Empty>} />
    </>
  );
}
