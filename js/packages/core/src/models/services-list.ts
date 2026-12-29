// The Services table: kind, status, and text filters, then one sorted page.
import type { ServiceRow } from "../stats/services.js";
import type { ModelParams } from "./input.js";
import { GROUP_PAGE_SIZE, type PageInfo, pagedRows, type SortValue } from "./paged.js";

/** Parameters that only pick from the services already read. */
export const SERVICE_LIST_PARAMS = ["q", "kind", "status", "page", "size", "sort", "desc"] as const;

const STATUS_RANK: Record<ServiceRow["status"], number> = { idle: 0, healthy: 1, degraded: 2, unhealthy: 3 };

const SERVICE_SORTS: Record<string, SortValue<ServiceRow>> = {
  name: (r) => r.name.toLowerCase(),
  status: (r) => STATUS_RANK[r.status],
  requests: (r) => r.requests,
  errors: (r) => r.errors,
  rate: (r) => r.errorRate,
  avg: (r) => r.avgMs ?? -1,
  p95: (r) => r.p95Ms ?? -1,
};

/** One page of the services that match. "all" and "" mean no filter. */
export function serviceListOf(rows: readonly ServiceRow[], p: ModelParams): { list: ServiceRow[]; paging: PageInfo } {
  const q = (p.q ?? "").trim().toLowerCase();
  const is = (want: string | undefined, v: string) => !want || want === "all" || want === v;
  const kept = rows.filter((r) => is(p.kind, r.kind) && is(p.status, r.status) && (!q || `${r.name}\n${r.detail ?? ""}`.toLowerCase().includes(q)));
  const page = pagedRows(kept, p, "", GROUP_PAGE_SIZE, SERVICE_SORTS, { key: "requests", desc: true });
  return { list: page.rows, paging: page.paging };
}
