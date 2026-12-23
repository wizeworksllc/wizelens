import type { Problem, ProblemsModel } from "@wizeworks/lens-core/internal";
import { fmtAgo, fmtCount, fmtDateTime } from "../../format";
import { navigate } from "../../routes";
import { Badge } from "../../ui/Badges";
import { ExportButton } from "../../ui/ExportButton";
import { Empty, Panel } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";
import { ProblemFilters } from "./ProblemFilters";
import { CauseLink, fmtMetric, lastedText, metricLabel, problemHref } from "./problemParts";

const NAMES_SHOWN = 3;

/** The service names of a problem, the first few written out. */
function servicesText(p: Problem): string {
  const names = [...new Set(p.services.map((s) => s.name))];
  return names.slice(0, NAMES_SHOWN).join(", ") + (names.length > NAMES_SHOWN ? ` +${names.length - NAMES_SHOWN}` : "");
}

/** The value furthest over normal, with what is normal under it. */
function Peak({ p, bucketMs }: { p: Problem; bucketMs: number }) {
  if (!p.worst) return <>–</>;
  const { metric, peak } = p.worst;
  return (
    <div className="wl-pb-peak">
      <span><strong>{fmtMetric(metric, peak.value, bucketMs)}</strong> {metricLabel(metric)}</span>
      <span className="wl-muted wl-small">Normal: {fmtMetric(metric, peak.normal, bucketMs)}</span>
    </div>
  );
}

/** The server sorts, so `sort` only marks a column as sortable. */
function columns(m: ProblemsModel): Column<Problem>[] {
  const now = m.meta.window.to;
  return [
    { key: "status", header: "Status", cell: (p) => <Badge tone={p.ongoing ? "danger" : "neutral"}>{p.ongoing ? "Ongoing" : "Over"}</Badge>, sort: (p) => Number(p.ongoing) },
    {
      key: "title",
      header: "Problem",
      cardTitle: true,
      cell: (p) => (
        <div className="wl-pb-cell">
          <a href={problemHref(p)} onClick={(e) => e.stopPropagation()}>{p.title}</a>
          <span className="wl-muted wl-small wl-truncate" title={p.services.map((s) => s.name).join(", ")}>{servicesText(p)}</span>
        </div>
      ),
      sort: (p) => p.title,
    },
    { key: "peak", header: "Peak", cell: (p) => <Peak p={p} bucketMs={m.bucketMs} />, sort: () => 0 },
    { key: "cause", header: "Suspected Cause", className: "wl-pb-cause-cell", cell: (p) => (p.cause ? <CauseLink cause={p.cause} /> : <span className="wl-muted">None found</span>), sort: () => 0 },
    { key: "services", header: "Services", num: true, cell: (p) => fmtCount(p.services.length), sort: (p) => p.services.length },
    { key: "anomalies", header: "Anomalies", num: true, cell: (p) => fmtCount(p.anomalyCount), sort: (p) => p.anomalyCount },
    { key: "start", header: "Started", cell: (p) => <span className="wl-nowrap" title={fmtDateTime(p.startMs)}>{fmtAgo(p.startMs, now)}</span>, sort: (p) => p.startMs },
    { key: "lasted", header: "Lasted", num: true, cell: (p) => <span className="wl-nowrap">{lastedText(p, now)}</span>, sort: (p) => p.endMs - p.startMs },
  ];
}

function EmptyTable({ m }: { m: ProblemsModel }) {
  if (m.total > 0) return <Empty title="No problems match these filters" />;
  if (m.baseline.learning) return <Empty title="No problems yet">Problems show up once WizeLens knows what normal looks like here.</Empty>;
  return <Empty title="No problems in this range">Every service and endpoint stayed within its normal error rate, p95, and traffic.</Empty>;
}

/** One page of problems, filtered and sorted by the server; a row opens its problem. */
export function ProblemTable({ m }: { m: ProblemsModel }) {
  const shown = m.paging.total;
  const title = shown === m.total ? `Problems (${fmtCount(shown)})` : `Problems (${fmtCount(shown)} of ${fmtCount(m.total)})`;
  return (
    <Panel flush title={title} action={<ExportButton page="problems" disabled={shown === 0} />}>
      <ProblemFilters sensitivity={m.sensitivity} />
      <Table columns={columns(m)} rows={m.problems} served={{ info: m.paging, noun: "problems" }} rowKey={(p) => p.id} onRowClick={(p) => navigate(problemHref(p))} empty={<EmptyTable m={m} />} />
    </Panel>
  );
}
