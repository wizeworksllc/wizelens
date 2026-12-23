import { Fragment } from "react";
import { requestOf, type Trace, type TraceListItem, type TracesModel } from "@wizeworks/lens-core/internal";
export { tracePath } from "@wizeworks/lens-core/internal";
import { traceRow } from "../../data/tagMatch";
import { fmtCount, fmtDateTime, fmtMs, fmtTime, shortId, shortPath } from "../../format";
import { hrefTo, setQuery, useRoute } from "../../routes";
import { Dot, toneOfHealth, type Tone } from "../../ui/Badges";
import { ExportButton } from "../../ui/ExportButton";
import { Empty, Panel, ViewAll } from "../../ui/Panel";
import type { Column } from "../../ui/Table";
import { TaggedTable } from "../../ui/TaggedTable";
import { TraceFilters } from "./TraceFilters";

export function traceTone(t: Trace): Tone {
  const row = requestOf(t);
  if (row) return toneOfHealth(row.health);
  return t.status === "error" ? "danger" : "success";
}

/** A path that wraps after its slashes; a word breaks only when it is wider than the column. */
const atSlashes = (path: string) => path.split("/").map((part, i) => (i === 0 ? part : <Fragment key={i}>/<wbr />{part}</Fragment>));

const COLUMNS: Column<TraceListItem>[] = [
  {
    key: "path",
    header: "Path · trace ID",
    sort: true,
    cell: (t) => (
      <span className="wl-trace-cell">
        <span title={t.path}>{atSlashes(shortPath(t.path))}</span>
        <a href={hrefTo("traces", [], { trace: t.traceId })} className="wl-mono wl-small" onClick={(e) => e.stopPropagation()}>{shortId(t.traceId)}</a>
      </span>
    ),
  },
  { key: "time", header: "Time", className: "wl-nowrap", sort: true, cell: (t) => <span title={fmtDateTime(t.startMs)}>{fmtTime(t.startMs)}</span> },
  { key: "duration", header: "Duration", num: true, sort: true, cell: (t) => fmtMs(t.durationMs) },
  { key: "status", header: "Status", num: true, sort: true, cell: (t) => <Dot tone={t.health ? toneOfHealth(t.health) : t.status === "error" ? "danger" : "success"} title={t.status} /> },
];

/** One page of the traces that match the filter. A click shows the trace on the right. */
export function RecentTraces({ m }: { m: TracesModel }) {
  const query = useRoute().query.get("q") ?? "";
  const action = (
    <span className="wl-row-actions">
      <ExportButton page="traces" disabled={m.matching === 0} />
      <ViewAll href={hrefTo("requests", [], { q: query })} label="View requests" />
    </span>
  );
  return (
    <Panel flush title={`Traces (${fmtCount(m.matching)})`} action={action}>
      <TraceFilters filter={m.filter} />
      <TaggedTable
        kind="traces"
        itemOf={traceRow}
        tagged="path"
        columns={COLUMNS}
        rows={m.recent}
        served={{ info: m.paging, noun: "traces" }}
        rowKey={(t) => t.traceId}
        selectedKey={m.selected?.traceId ?? null}
        onRowClick={(t) => setQuery({ trace: t.traceId })}
        empty={<Empty>{query ? "No traces match." : "No traces in this time range yet."}</Empty>}
      />
    </Panel>
  );
}
