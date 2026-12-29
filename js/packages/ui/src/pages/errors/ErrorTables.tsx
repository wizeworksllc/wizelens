import { ErrorFilters } from "./ErrorFilters";
import { ArrowDown, ArrowUp, Box, Monitor } from "lucide-react";
import { type ErrorGroup, errorGroupDoc, errorGroupLabel, type ErrorsModel, errorText, type IssueInfo, isErrorFiltered, isNoise, isWebAppName, percentChange, type ServiceErrorRow } from "@wizeworks/lens-core/internal";
import { fmtCount, fmtPct, fmtTime } from "../../format";
import { setQuery } from "../../routes";
import { DotText } from "../../ui/Badges";
import { Empty, Panel } from "../../ui/Panel";
import { Sparkline } from "../../ui/Sparkline";
import { useIssueBulk } from "../../ui/IssueBulk";
import { IssueBadge } from "../../ui/IssueControls";
import { useSetService } from "../../ui/ServiceSelect";
import { type Column, Table } from "../../ui/Table";
import { ExportButton } from "../../ui/ExportButton";
import { withTags } from "../../ui/TagChips";
import { useGroupTags } from "../../data/tagMatch";

const pathOf = (endpoint: string) => endpoint.replace(/^[A-Z]+ /, "");

/** What failed, and where under it, so the table fits beside the details. */
const ErrorCell = ({ g }: { g: ErrorGroup }) => (
  <span className="wl-err-cell">
    <span className="wl-err-what" title={errorText(g)}>{errorText(g)}</span>
    <span className="wl-truncate wl-muted wl-small" title={`${g.service} · ${g.endpoint}`}>{g.service} · {pathOf(g.endpoint)}</span>
  </span>
);

const groupColumns = (issues: Record<string, IssueInfo>): Column<ErrorGroup>[] => [
  { key: "recent", header: "Last Seen", className: "wl-nowrap", sort: true, cell: (g) => fmtTime(g.lastSeenMs) },
  {
    key: "status",
    header: "Status",
    cell: (g) => (
      <span className="wl-err-status">
        <DotText tone={isNoise(g) ? "neutral" : "danger"} colorText>{errorGroupLabel(g)}</DotText>
        <IssueBadge info={issues[g.key]} />
      </span>
    ),
  },
  { key: "error", header: "Error", className: "wl-err-text wl-fill", cell: (g) => <ErrorCell g={g} /> },
  { key: "count", header: "Count", num: true, sort: true, cell: (g) => fmtCount(g.count) },
];

/** An empty list: a filter hid them, only resolved or ignored ones failed, or nothing failed. */
function NoGroups({ stats, filtered }: { stats: ErrorsModel; filtered: boolean }) {
  if (filtered) return <Empty title="No matching exceptions">Try another filter or a wider time range.</Empty>;
  const closed = stats.cards.exceptions;
  if (stats.filter.status !== "unresolved" || closed === 0) return <Empty title="No exceptions">Nothing failed in this time range.</Empty>;
  return (
    <Empty title="No unresolved exceptions">
      {fmtCount(closed)} {closed === 1 ? "exception in this range is" : "exceptions in this range are"} resolved or ignored.{" "}
      <button type="button" className="wl-link-btn" onClick={() => setQuery({ status: "all", page: null })}>
        Show all statuses
      </button>
    </Empty>
  );
}

/** One page of the exception groups that match the filter. A row shows its details. */
export function RecentExceptionsPanel({ stats, selected }: { stats: ErrorsModel; selected: string | null }) {
  const filtered = isErrorFiltered(stats.filter);
  const groupTags = useGroupTags();
  const bulk = useIssueBulk("error", stats.groups.map((g) => g.key));
  return (
    <Panel title={`Exceptions (${fmtCount(stats.groupCount)})`} flush className="wl-err-list" action={<ExportButton page="errors" disabled={stats.groupCount === 0} />}>
      <ErrorFilters stats={stats} />
      {bulk.bar}
      <Table
        select={bulk.select}
        columns={withTags(groupColumns(stats.issues), "error", (g) => groupTags("errors", errorGroupDoc(g)))}
        rows={stats.groups}
        served={{ info: stats.paging, noun: "groups" }}
        rowKey={(g) => g.key}
        selectedKey={selected}
        onRowClick={(g) => setQuery({ group: g.key })}
        empty={<NoGroups stats={stats} filtered={filtered} />}
      />
    </Panel>
  );
}

function Change({ now, before }: { now: number; before: number }) {
  const pct = percentChange(now, before);
  if (pct === null) return <span className="wl-muted">–</span>;
  const Arrow = pct >= 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`wl-err-change ${pct > 0 ? "wl-text-error" : "wl-text-ok"}`}>
      <Arrow aria-hidden="true" />
      {fmtPct(Math.abs(pct))}
    </span>
  );
}

function serviceColumns(): Column<ServiceErrorRow>[] {
  return [
    { key: "service", header: "Service", cell: (s) => <span className="wl-cell-icon">{isWebAppName(s.service) ? <Monitor aria-hidden="true" /> : <Box aria-hidden="true" />}{s.service}</span> },
    { key: "exceptions", header: "Exceptions", num: true, sort: (s) => s.exceptions, cell: (s) => fmtCount(s.exceptions) },
    { key: "rate", header: "Error Rate", num: true, sort: (s) => s.errorRate, cell: (s) => (s.requests ? fmtPct(s.errorRate) : "–") },
    { key: "trend", header: "Trend", cell: (s) => <Sparkline values={s.trend} width={110} height={24} color="var(--wl-red)" /> },
    { key: "change", header: "", srHeader: "Change", num: true, cell: (s) => <Change now={s.exceptions} before={s.prevExceptions} /> },
  ];
}

/** Exceptions and error rate per service. A row filters the page by that service. */
export function ErrorsByServicePanel({ stats }: { stats: ErrorsModel }) {
  const pick = useSetService();
  return (
    <Panel flush title="Errors by Service">
      <Table paging={{ noun: "services", key: "svc" }} find={{ placeholder: "Find a service", text: (s) => [s.service] }} columns={serviceColumns()} rows={stats.services} rowKey={(s) => s.service} selectedKey={stats.filter.service || null} onRowClick={(s) => pick(s.service === stats.filter.service ? "" : s.service)} empty={<Empty>No services seen yet.</Empty>} />
    </Panel>
  );
}
