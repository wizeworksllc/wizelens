import { isFailed, type RequestItem } from "@wizeworks/lens-core/internal";
import { fmtMs, fmtTime } from "../../format";
import { MidPath } from "../../ui/MidPath";
import { CountBadge, DotText, toneOfStatus } from "../../ui/Badges";
import type { Column } from "../../ui/Table";

const durationCell = (r: RequestItem) => <span className={isFailed(r) ? "wl-text-error" : undefined}>{fmtMs(r.durationMs)}</span>;

/** The request table columns. The server sorts by each. */
export const REQUEST_COLUMNS: Column<RequestItem>[] = [
  { key: "time", header: "Time", sort: true, cell: (r) => fmtTime(r.startMs), className: "wl-nowrap" },
  { key: "path", header: "Path", sort: true, cardTitle: true, cell: (r) => <MidPath path={r.path} className="wl-rq-path" /> },
  { key: "method", header: "Method", sort: true, cell: (r) => r.method },
  { key: "status", header: "Status", sort: true, cell: (r) => <DotText tone={toneOfStatus(r.status)} colorText={(r.status ?? 0) >= 500 && !r.expected}>{r.aborted ? "Aborted" : (r.status ?? "…")}</DotText> },
  { key: "duration", header: "Duration", sort: true, cell: durationCell, className: "wl-nowrap" },
  { key: "sql", header: "SQL", sort: true, cell: (r) => r.dbCount },
  { key: "db", header: "DB Time", sort: true, cell: (r) => (r.dbCount ? fmtMs(r.dbMs) : "–"), className: "wl-nowrap" },
  { key: "errors", header: "Errors", sort: true, cell: (r) => <CountBadge n={r.errors} /> },
  { key: "fetch", header: "Fetch", sort: true, cell: (r) => (r.fetchCount ? fmtMs(r.fetchMs) : "–"), className: "wl-nowrap" },
  { key: "service", header: "Service", sort: true, cell: (r) => r.service, className: "wl-nowrap" },
  { key: "insights", header: "Insights", sort: true, cell: (r) => <CountBadge n={r.insights} /> },
];
