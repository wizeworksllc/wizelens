import type { ReactNode } from "react";
import type { RequestsModel } from "@wizeworks/lens-core/internal";
import { traceRow, useRowTags } from "../../data/tagMatch";
import { fmtCount } from "../../format";
import { setQuery } from "../../routes";
import { ExportButton } from "../../ui/ExportButton";
import { Empty, Panel } from "../../ui/Panel";
import { Table } from "../../ui/Table";
import { withTags } from "../../ui/TagChips";
import { REQUEST_COLUMNS } from "./columns";

/** Sorted, paged request list with CSV export. A row click opens the side panel. Sort and page live in the URL. */
export function RequestsTable({ model, selectedId, filters }: { model: RequestsModel; selectedId: string | null; filters: ReactNode }) {
  const tagsOf = useRowTags("requests", model.rows, traceRow);
  const title = (
    <h2>
      Requests ({fmtCount(model.total)}){!selectedId && model.total > 0 && <span className="wl-muted wl-small wl-rq-pick"> · pick one to see its details</span>}
    </h2>
  );
  // With the details open, Fetch and Insights make room; both are in the details too.
  const columns = withTags(REQUEST_COLUMNS.filter((c) => !selectedId || (c.key !== "fetch" && c.key !== "insights")), "path", tagsOf);
  const empty = (
    <Empty title={model.filtered ? "No requests match these filters" : "No requests in this range"}>
      {model.filtered ? "Change or reset the filters." : "Use your app and requests show up here."}
    </Empty>
  );
  return (
    <Panel flush title={title} action={<ExportButton page="requests" disabled={model.total === 0} />}>
      {filters}
      <Table columns={columns} rows={model.rows} served={{ info: model.paging, noun: "requests" }} rowKey={(r) => r.traceId} selectedKey={selectedId} onRowClick={(r) => setQuery({ trace: r.traceId })} empty={empty} />
    </Panel>
  );
}
