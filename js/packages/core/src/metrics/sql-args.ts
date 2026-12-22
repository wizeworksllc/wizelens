// Parameters and scope conditions shared by the metric SQL of every dialect.
import type { Tier } from "../scale/window.js";
import { chType } from "../scale/sql/dialect.js";

export type MetricDialect = "pg" | "sqlite" | "ch";

export interface MetricSql {
  sql: string;
  args: unknown[];
}

/** Which rows: organization, projects, and env (each optional on the hub), one service, some metric names. */
export interface MetricSqlScope {
  /** The organization every row must belong to (the cloud). */
  org?: string;
  /** The projects read; missing means all (the hub), an empty list reads nothing. */
  projects?: readonly string[];
  env?: string;
  service?: string;
  names?: readonly string[];
  /** Only these series keys (a host's, node's, or pod's series). */
  keys?: readonly string[];
}

/** MetricPlaceholders in the order they appear in the text, which SQLite needs. */
export class MetricArgs {
  readonly list: unknown[] = [];
  constructor(readonly d: MetricDialect) {}
  p(v: unknown): string {
    this.list.push(v);
    if (this.d === "ch") return `{p${this.list.length}:${chType(v)}}`;
    return this.d === "pg" ? `$${this.list.length}` : "?";
  }
  in(col: string, vals: readonly unknown[]): string {
    if (this.d === "ch") return `${col} IN ${this.p([...vals])}`;
    return this.d === "pg" ? `${col} = ANY(${this.p(vals)})` : `${col} IN (SELECT value FROM json_each(${this.p(JSON.stringify(vals))}))`;
  }
}

export const metricProjectColumn = (d: MetricDialect): string => (d === "sqlite" ? "project" : "project_id");
export const metricTable = (t: Tier): string => `metric_${t.name}`;

/** The organization and project conditions, for the rollup tables and for metric_series. */
export function metricOwnerWhere(a: MetricArgs, s: MetricSqlScope): string[] {
  const pc = metricProjectColumn(a.d);
  const out: string[] = [];
  if (s.org !== undefined) {
    if (a.d === "sqlite") throw new Error("The sqlite metric tables have no organization column.");
    out.push(`org_id = ${a.p(s.org)}`);
  }
  if (s.projects) out.push(!s.projects.length ? "1 = 0" : s.projects.length === 1 ? `${pc} = ${a.p(s.projects[0])}` : a.in(pc, s.projects));
  return out;
}
