import { useMemo } from "react";
import type { Span } from "@wizeworks/lens-core/internal";
import { fmtMs } from "../../format";
import { Empty } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";
import { badgesFor, FindingBadges, rowClass, ServiceChip, type TabProps } from "./tabParts";

const isHttp = (s: Span) => s.category === "http.client" || s.category === "http.server" || s.category === "browser";
const direction = (s: Span) => (s.category === "http.server" ? "IN" : s.category === "browser" ? "WEB" : "OUT");
const targetOf = ({ attributes: a, name }: Span) => String(a["url.full"] ?? a["http.route"] ?? a["url.path"] ?? name);
const methodOf = (s: Span) => String(s.attributes["http.request.method"] ?? "");
const statusOf = (s: Span) => s.attributes["http.response.status_code"];

function columns(props: TabProps, kinds: ReturnType<typeof badgesFor>): Column<Span>[] {
  return [
    { key: "direction", header: "Direction", sort: direction, cell: (s) => <span className={`wl-cat wl-cat-${s.category.replace(".", "-")}`}>{direction(s)}</span> },
    { key: "method", header: "Method", className: "wl-mono", sort: methodOf, cell: methodOf },
    { key: "url", header: "URL / route", className: "wl-mono wl-wrap", sort: targetOf, cell: (s) => <>{targetOf(s)} <FindingBadges kinds={kinds.get(s.spanId)} /></> },
    { key: "service", header: "Service", sort: (s) => s.service, cell: (s) => <ServiceChip service={s.service} trace={props.trace} /> },
    { key: "status", header: "Status", num: true, sort: (s) => Number(statusOf(s) ?? 0), cell: (s) => <span className={Number(statusOf(s)) >= 400 ? "wl-text-error" : undefined}>{String(statusOf(s) ?? "–")}</span> },
    { key: "duration", header: "Duration", num: true, sort: (s) => s.durationMs, cell: (s) => fmtMs(s.durationMs) },
  ];
}

export function HttpTab(props: TabProps) {
  const spans = props.trace.spans.filter(isHttp);
  const kinds = useMemo(() => badgesFor(props.findings), [props.findings]);
  return (
    <>
      <Table
        key={props.trace.traceId}
        paging={{ noun: "calls", key: "http" }}
        columns={columns(props, kinds)}
        rows={spans}
        rowKey={(s) => s.spanId}
        rowClass={(s) => rowClass(s, props)}
        onRowClick={(s) => props.onSelect(s.spanId)}
        find={{ placeholder: "Find a call", text: (s) => [methodOf(s), targetOf(s), s.service, String(statusOf(s) ?? "")] }}
        empty={<Empty>No HTTP activity in this request.</Empty>}
      />
      {spans.some((s) => s.category === "browser") && <p className="wl-chart-note">A page view (WEB) has no method or status: the browser does not report them for the page itself.</p>}
    </>
  );
}
