import { Boxes, Clock, RotateCcw, Server, Skull } from "lucide-react";
import type { KubeModel } from "@wizeworks/lens-core/internal";
import { useData } from "../../data/hooks";
import { listParams, useInfraModel } from "../../data/infra";
import { fmtCount } from "../../format";
import { hrefTo, setQuery, useRoute } from "../../routes";
import { SearchInput, Select } from "../../ui/Controls";
import { FilterPanel } from "../../ui/FilterPanel";
import { PageHeader, Panel, TabBar } from "../../ui/Panel";
import { KubeNodePage, KubePodPage } from "./KubeDetail";
import { NodesTable, PodsTable, WorkloadsTable } from "./KubeTables";
import { InfraExport } from "./InfraExport";
import { InfraCard, NoInfra } from "./infraParts";
import { partOf } from "./links";
import "../../styles/pages/infra.css";

type View = "pods" | "workloads" | "nodes";
const VIEWS: [View, string][] = [["pods", "Pods"], ["workloads", "Workloads"], ["nodes", "Nodes"]];

function Cards({ m }: { m: KubeModel }) {
  const s = m.summary;
  return (
    <div className="wl-grid wl-grid-stats">
      <InfraCard icon={Server} label="Nodes" value={`${fmtCount(s.readyNodes)} of ${fmtCount(s.nodes)}`} note="ready" danger={s.readyNodes < s.nodes} />
      <InfraCard icon={Boxes} label="Pods" value={fmtCount(s.pods)} note={`${fmtCount(s.running)} running, ${fmtCount(s.failed)} failed`} />
      <InfraCard icon={Clock} label="Pending Pods" value={fmtCount(s.pending)} note="waiting to be scheduled or started" danger={s.pending > 0} />
      <InfraCard icon={RotateCcw} label="Restarts" value={fmtCount(s.restartsNew)} note={<>container restarts in this range · <Skull size={12} aria-hidden={true} /> {fmtCount(s.oomKills)} out of memory</>} danger={s.restartsNew > 0 || s.oomKills > 0} />
    </div>
  );
}

const PHASES: [string, string][] = [["", "All phases"], ...["Running", "Pending", "Failed", "Succeeded", "Unknown"].map((p): [string, string] => [p, p])];
/** A filter change goes back to the first page of every list. */
const pick = (updates: Record<string, string | null>) => setQuery({ ...updates, podspage: null, workloadspage: null, nodespage: null });

/** The filters of the open tab: nodes have no namespace, and only pods have a phase. */
function Filters({ m, q, view }: { m: KubeModel; q: Record<string, string>; view: View }) {
  const ns = view === "nodes" ? "" : q.ns;
  const phase = view === "pods" ? q.phase : "";
  return (
    <FilterPanel active={[q.cluster, ns, phase]}>
      <SearchInput value={q.q ?? ""} onChange={(v) => pick({ q: v || null })} placeholder="Find a pod, workload, or node" />
      {m.clusters.length > 1 && <Select value={q.cluster ?? ""} options={[["", "All clusters"], ...m.clusters.map((c): [string, string] => [c, c])]} onChange={(v) => pick({ cluster: v || null })} label="Cluster" />}
      {view !== "nodes" && <Select value={q.ns ?? ""} options={[["", "All namespaces"], ...m.namespaces.map((n): [string, string] => [n, n])]} onChange={(v) => pick({ ns: v || null })} label="Namespace" />}
      {view === "pods" && <Select value={q.phase ?? ""} options={PHASES} onChange={(v) => pick({ phase: v || null })} label="Phase" />}
    </FilterPanel>
  );
}

function Overview() {
  const { query } = useRoute();
  const q: Record<string, string> = Object.fromEntries(query);
  const view = (VIEWS.some(([v]) => v === q.view) ? q.view : "pods") as View;
  const params = { cluster: q.cluster, ns: q.ns, workload: q.workload, q: q.q, phase: q.phase, gone: q.gone, ...listParams(query, view) };
  const state = useInfraModel("kubernetes", params);
  const { updatedMs } = useData();
  const m = state.model;
  const none = state.supported && m && m.summary.nodes === 0 && m.summary.pods === 0 && !q.q && !q.ns && !q.workload;
  return (
    <div className="wl-infra-page">
      <PageHeader title="Kubernetes" subtitle="Clusters, nodes, workloads, and pods: what runs where, what restarts, and what waits." />
      {state.error && <div className="wl-banner wl-banner-error">Could not load Kubernetes: {state.error}</div>}
      {state.loading && !m && <div className="wl-banner wl-banner-info">Loading Kubernetes…</div>}
      {(!state.supported || none) && <NoInfra supported={state.supported} what="Kubernetes" />}
      {m && !none && (
        <>
          <Cards m={m} />
          {q.workload && (
            <div className="wl-banner wl-banner-info">
              Showing the pods of {q.workload.split("/").slice(1).join(" ")}. <a href={hrefTo("kubernetes", [], { view: "pods" })}>Show all pods</a>
            </div>
          )}
          <Panel flush title={<TabBar tabs={VIEWS} value={view} onChange={(v) => setQuery({ view: v === "pods" ? null : v })} />} action={<InfraExport page="kubernetes" list={view} params={params} />}>
            <Filters m={m} q={q} view={view} />
            {view === "pods" && <PodsTable m={m} />}
            {view === "workloads" && <WorkloadsTable rows={m.workloads} info={m.paging.workloads} />}
            {view === "nodes" && <NodesTable rows={m.nodes} info={m.paging.nodes} now={updatedMs} />}
          </Panel>
        </>
      )}
    </div>
  );
}

/** The cluster overview, or one node (`#/kubernetes/node/<name>`) or pod (`#/kubernetes/pod/<namespace>/<name>`). */
export function KubernetesPage() {
  const [kind, a, b] = useRoute().params;
  if (kind === "node" && a) return <KubeNodePage key={a} name={partOf(a)} />;
  if (kind === "pod" && a && b) return <KubePodPage key={`${a}/${b}`} ns={partOf(a) === "-" ? "" : partOf(a)} name={partOf(b)} />;
  return <Overview />;
}
