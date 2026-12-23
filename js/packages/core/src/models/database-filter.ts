// The Database page filter: which query shapes the list shows, in what order, one page at a time.
import { splitKey } from "../scale/kinds.js";
import type { AggOrder, GroupNeed } from "../scale/needs.js";
import { type ModelParams, scoped, serviceParam } from "./input.js";
import { groupPage } from "./paged.js";
import { groupNeed } from "./read.js";

export type QuerySort = "avg" | "count" | "total" | "slow" | "errors";

export interface QueryFilter {
  /** The service that ran the queries (display name); "" for all. */
  service: string;
  /** Text in the query. */
  q: string;
  /** A table name the query mentions. */
  table: string;
  /** SELECT, INSERT, UPDATE, DELETE, or OTHER. */
  operation: string;
  /** A database as the Services page names it, for example "postgresql · shop". */
  database: string;
  sort: QuerySort;
  desc: boolean;
}

export const QUERY_PAGE_SIZE = 15;

// "slow": the runs at or over the slow limit, the first counter of a query shape.
const SORT_BY: Record<QuerySort, AggOrder> = { avg: "avg", count: "n", total: "sum", slow: "c0", errors: "err" };

/** The page of query shapes: its order, and where it sits. */
export const queryListPage = (p: ModelParams) => groupPage(p, "", QUERY_PAGE_SIZE, SORT_BY, { key: "avg", desc: true });

const querySort = (p: ModelParams) => {
  const { key, desc } = queryListPage(p).paging(0).sort!;
  return { sort: key as QuerySort, desc };
};

/** The filter from URL parameters: service, q, table, operation, database, sort (avg, count, total, slow, errors). */
export const queryFilterOf = (p: ModelParams): QueryFilter => ({
  service: serviceParam(p) ?? "",
  q: p.q?.trim() ?? "",
  table: p.table?.trim() ?? "",
  operation: p.operation?.trim().toUpperCase() ?? "",
  database: p.database?.trim() ?? "",
  ...querySort(p),
});

/** True when the list reads `db.qd` (keyed by operation, database, and query). */
const byDatabase = (f: QueryFilter) => !!(f.operation || f.database);

/** One page of matching query shapes. */
export function queryListNeed(f: QueryFilter, p: ModelParams): GroupNeed {
  const contains = [f.q, f.table].filter(Boolean);
  const filter = { ...(byDatabase(f) ? { parts: [f.operation || null, f.database || null, null] } : {}), ...(contains.length ? { contains } : {}) };
  return groupNeed("db.q", byDatabase(f) ? "db.qd" : "db.q", "cur", { top: true, hist: true, filter, order: queryListPage(p).order, ...scoped(f.service || undefined) });
}

/** The query text of a `db.q` or `db.qd` key. */
export const queryOfKey = (key: string): string => splitKey(key).at(-1)!;
