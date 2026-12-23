import { errorInfo, isErrorSpan, levelRank, releaseOf, type Span, type Trace } from "@wizeworks/lens-core/internal";
import { fmtMs } from "../../format";
import { Empty } from "../../ui/Panel";
import { ErrorStack } from "../errors/ResolvedStack";
import { shortCategory } from "../logs/LogParts";
import { ServiceChip } from "./tabParts";
import { pressable } from "../../ui/pressable";
import { type Column, Table } from "../../ui/Table";
import { StackBox } from "../../ui/StackBox";

interface Props {
  trace: Trace;
  onSelect: (spanId: string) => void;
}

type LogLine = Trace["logs"][number];

const logColumns = (trace: Trace): Column<LogLine>[] => [
  { key: "at", header: "At", num: true, className: "wl-muted", sort: (l) => l.timeMs, cell: (l) => `+${fmtMs(l.timeMs - trace.startMs)}` },
  { key: "level", header: "Level", sort: (l) => levelRank(l.level), cell: (l) => <span className={`wl-lvl wl-lvl-${l.level}`}>{l.level}</span> },
  { key: "service", header: "Service", sort: (l) => l.service, cell: (l) => <ServiceChip service={l.service} trace={trace} /> },
  { key: "category", header: "Category", className: "wl-muted wl-small", sort: (l) => l.category, cell: (l) => <span title={l.category}>{shortCategory(l.category)}</span> },
  { key: "message", header: "Message", className: "wl-wrap", cell: (l) => l.message },
];

export function LogsTab({ trace, onSelect }: Props) {
  const ids = new Map(trace.logs.map((l, i) => [l, String(i)]));
  return (
    <Table
      key={trace.traceId}
      paging={{ noun: "lines", key: "tracelogs" }}
      columns={logColumns(trace)}
      rows={trace.logs}
      rowKey={(l) => ids.get(l)!}
      canOpen={(l) => !!l.spanId}
      onRowClick={(l) => l.spanId && onSelect(l.spanId)}
      find={{ placeholder: "Find a log line", text: (l) => [l.level, l.service, l.category, l.message] }}
      empty={<Empty>No logs were written during this request. Fastify's own "incoming request" and "request completed" lines are not kept: the timeline shows the request.</Empty>}
    />
  );
}

// A browser error's stack opens on its original source (source maps), with the raw stack one click away.
function BrowserStack({ span }: { span: Span }) {
  const e = errorInfo(span);
  return (
    <div onClick={(ev) => ev.stopPropagation()}>
      <ErrorStack event={{ type: e.type ?? "Error", message: e.message, stack: e.stack, browser: true, release: releaseOf(span), traceId: span.traceId, spanId: span.spanId }} />
    </div>
  );
}

export function ErrorsTab({ trace, onSelect }: Props) {
  const spans = new Map(trace.spans.map((s) => [s.spanId, s]));
  const errors = trace.spans.filter(isErrorSpan).map(errorInfo);
  if (errors.length === 0) return <Empty>No errors in this request.</Empty>;
  return (
    <ul className="wl-error-list">
      {errors.map((e) => (
        <li key={e.spanId} className="wl-error-item" {...pressable(() => onSelect(e.spanId))}>
          <div className="wl-error-head">
            <ServiceChip service={e.service} trace={trace} />
            <strong>{e.type ?? "Error"}</strong>
            <span className="wl-muted">in {e.name}</span>
          </div>
          <div className="wl-error-msg">{e.message}</div>
          {e.stack && spans.get(e.spanId)?.category === "browser" ? <BrowserStack span={spans.get(e.spanId)!} /> : e.stack && <StackBox text={e.stack} />}
        </li>
      ))}
    </ul>
  );
}
