import { messageRows, type Trace } from "@wizeworks/lens-core/internal";
import { fmtMs } from "../../format";
import { breakable } from "../../ui/breakable";
import { Empty } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";

type Row = ReturnType<typeof messageRows>[number];

const COLUMNS: Column<Row>[] = [
  { key: "operation", header: "Operation", sort: (m) => m.operation, cell: (m) => <span className="wl-cat wl-cat-messaging">{m.operation}</span> },
  { key: "message", header: "Message", sort: (m) => m.message ?? "", cell: (m) => (m.message ? <strong>{breakable(m.message)}</strong> : <span className="wl-muted">Not named</span>) },
  { key: "queue", header: "Queue", className: "wl-mono", sort: (m) => m.queue ?? "", cell: (m) => m.queue },
  { key: "service", header: "Service", sort: (m) => m.service, cell: (m) => m.service },
  { key: "id", header: "Message id", className: "wl-mono wl-muted", cell: (m) => m.messageId ?? "–" },
  { key: "duration", header: "Duration", num: true, sort: (m) => m.durationMs, cell: (m) => fmtMs(m.durationMs) },
];

/** Every message this trace sent or handled: what it was, which service, which queue, and how long it took. */
export function MessagesTab({ trace, onSelect }: { trace: Trace; onSelect: (spanId: string | null) => void }) {
  return (
    <Table
      key={trace.traceId}
      paging={{ noun: "messages", key: "messages" }}
      columns={COLUMNS}
      rows={messageRows(trace.spans)}
      rowKey={(m) => m.spanId}
      rowClass={(m) => (m.error ? "wl-row-error" : "")}
      onRowClick={(m) => onSelect(m.spanId)}
      find={{ placeholder: "Find a message", text: (m) => [m.operation, m.message, m.queue, m.service, m.messageId] }}
      empty={<Empty>No messages were sent or handled in this request.</Empty>}
    />
  );
}
