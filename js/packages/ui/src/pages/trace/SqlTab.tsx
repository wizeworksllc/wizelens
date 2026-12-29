import { useMemo } from "react";
import { busyMs, queryText, type Span, type Trace } from "@wizeworks/lens-core/internal";
import { fmtMs } from "../../format";
import { Empty } from "../../ui/Panel";
import { badgesFor, FindingBadges, rowClass, ServiceChip, type TabProps } from "./tabParts";
import { type Column, Table } from "../../ui/Table";
import { SqlParams, SqlText } from "./SqlParts";

const systemOf = (s: Span) => String(s.attributes["db.system.name"] ?? "");
const rowsOf = (s: Span) => s.attributes["db.response.returned_rows"];

function QueryCell({ span: s, kinds }: { span: Span; kinds: ReturnType<typeof badgesFor> }) {
  return (
    <div className="wl-sql-query">
      <FindingBadges kinds={kinds.get(s.spanId)} />
      <SqlText sql={queryText(s)} />
      {s.attributes["wizelens.db.parameters"] != null && <SqlParams raw={String(s.attributes["wizelens.db.parameters"])} sql={queryText(s)} />}
    </div>
  );
}

function columns(trace: Trace, spans: Span[], kinds: ReturnType<typeof badgesFor>): Column<Span>[] {
  const place = new Map(spans.map((s, i) => [s.spanId, i + 1]));
  return [
    { key: "n", header: "#", num: true, className: "wl-muted", sort: (s) => place.get(s.spanId)!, cell: (s) => place.get(s.spanId) },
    { key: "query", header: "Query", cardTitle: true, className: "wl-sql-cell", sort: queryText, cell: (s) => <QueryCell span={s} kinds={kinds} /> },
    { key: "service", header: "Service", sort: (s) => s.service, cell: (s) => <ServiceChip service={s.service} trace={trace} /> },
    { key: "system", header: "Database", className: "wl-muted", sort: systemOf, cell: (s) => <>{systemOf(s) || "–"}{s.attributes["wizelens.db.adapter"] != null && <small> via {String(s.attributes["wizelens.db.adapter"])}</small>}</> },
    { key: "rows", header: "Rows", num: true, sort: (s) => Number(rowsOf(s) ?? -1), cell: (s) => String(rowsOf(s) ?? "–") },
    { key: "duration", header: "Duration", num: true, sort: (s) => s.durationMs, cell: (s) => <strong>{fmtMs(s.durationMs)}</strong> },
  ];
}

export function SqlTab(props: TabProps) {
  const { trace, findings, onSelect } = props;
  const spans = trace.spans.filter((s) => s.category === "db");
  const badges = useMemo(() => badgesFor(findings), [findings]);
  const unique = new Set(spans.map(queryText)).size;
  const total = spans.reduce((t, s) => t + s.durationMs, 0);
  const wall = busyMs(spans);
  if (spans.length === 0) return <Empty>No database calls in this request.</Empty>;
  return (
    <>
      <div className="wl-tab-summary">
        <span>
          <strong>{spans.length}</strong> queries
        </span>
        <span>
          <strong>{unique}</strong> unique
        </span>
        <span>
          <strong>{fmtMs(total)}</strong> total
        </span>
        {total - wall >= 1 && (
          <span title="Queries that ran at the same time count once">
            <strong>{fmtMs(wall)}</strong> wall time
          </span>
        )}
      </div>
      <Table
        key={trace.traceId}
        paging={{ noun: "queries", key: "sql", size: 50 }}
        columns={columns(trace, spans, badges)}
        rows={spans}
        rowKey={(q) => q.spanId}
        rowClass={(q) => rowClass(q, props)}
        onRowClick={(q) => onSelect(q.spanId)}
        find={{ placeholder: "Find a query", text: (q) => [queryText(q), q.service, systemOf(q)] }}
      />
    </>
  );
}
