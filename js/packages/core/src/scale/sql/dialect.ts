// SQL dialects for the stats tables: Postgres and PGlite (cloud small mode, `$n`), SQLite (hub, `?`), and ClickHouse (cloud scale mode, `{pN:Type}`).

export type DialectName = "pg" | "sqlite" | "ch";

export interface Dialect {
  name: DialectName;
  /** The project column: project_id on the cloud, project on the hub. */
  project: string;
  /** The organization column, on the cloud only: every row names its organization. */
  org?: string;
  /** Text columns have trigram indexes (`<table>_fts`, SQLite FTS5) that "contains" can read. */
  fts?: boolean;
}

export const PG_DIALECT: Dialect = { name: "pg", project: "project_id", org: "org_id" };
export const SQLITE_DIALECT: Dialect = { name: "sqlite", project: "project", fts: true };
/** ClickHouse reads views with the Postgres table names, so the same SQL reads merged rows. */
export const CH_DIALECT: Dialect = { name: "ch", project: "project_id", org: "org_id" };

/** Runs one read and returns its rows. Hosts wrap their driver (async pg, or sync node:sqlite). */
export interface SqlRunner {
  all(sql: string, params: readonly unknown[]): Promise<Record<string, unknown>[]>;
}

/** One write, ready for the host's driver. */
export interface Statement {
  sql: string;
  params: unknown[];
}

/** Which rows a query reads. Missing projects means all (the hub); the cloud always names its organization and projects. */
export interface SqlScope {
  /** The organization every row must belong to. */
  org?: string;
  /** The projects read; an empty list reads nothing. */
  projects?: readonly string[];
  /** With more than one project: each one's label, so rows named by a service stay apart ("api · Shop"). */
  labels?: Readonly<Record<string, string>>;
  env?: string;
}

/** Where reads go: the dialect, the driver, and the scope. */
export interface SqlSource {
  d: Dialect;
  run: SqlRunner;
  scope: SqlScope;
}

/** A parameter as the driver takes it: SQLite has no booleans, and Postgres text cannot hold NUL. */
export function paramOf(d: Dialect, v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === "boolean") return d.name === "sqlite" ? (v ? 1 : 0) : v;
  if (typeof v === "string" && d.name === "pg" && v.includes("\u0000")) return v.replaceAll("\u0000", "�");
  return v;
}

/** A number written into SQL text. Only for numbers the code computes, never for input. */
export function lit(v: number): string {
  if (!Number.isFinite(v)) throw new Error(`Not a finite number: ${v}`);
  return String(v);
}

/** A time (ms) written into SQL to compare with a time column. ClickHouse uses its sort key only when the literal is a Float64, as the column is. */
export const msLit = (d: Dialect, v: number): string => (d.name === "ch" ? `toFloat64(${lit(v)})` : lit(v));

/** ClickHouse takes at most 128 KB for one parameter, and a list of SQL texts can pass that. */
const CH_LIST_BYTES = 60_000;

/** `values` in lists that each fit one ClickHouse parameter. */
function chLists(values: readonly string[]): string[][] {
  const out: string[][] = [[]];
  let size = 0;
  for (const v of values) {
    const bytes = v.length * 3 + 4;
    if (size && size + bytes > CH_LIST_BYTES) (out.push([]), (size = 0));
    out.at(-1)!.push(v);
    size += bytes;
  }
  return out;
}

/** Collects parameters in text order, so the same builder serves `$n` and `?`. */
export class SqlText {
  readonly params: unknown[] = [];

  constructor(readonly d: Dialect) {}

  /** A parameter placeholder for `v`. Call it in the order the text reads. */
  p(v: unknown): string {
    this.params.push(paramOf(this.d, v));
    if (this.d.name === "ch") return `{p${this.params.length}:${chType(v)}}`;
    return this.d.name === "pg" ? `$${this.params.length}` : "?";
  }

  /** `col` is one of `values`. */
  in(col: string, values: readonly string[]): string {
    if (this.d.name === "pg") return `${col} = ANY(${this.p(values.map((v) => paramOf(this.d, v)))})`;
    if (this.d.name === "ch") {
      if (!values.length) return "1 = 0";
      const lists = chLists(values).map((l) => `${col} IN ${this.p(l)}`);
      return lists.length > 1 ? `(${lists.join(" OR ")})` : lists[0]!;
    }
    return `${col} IN (SELECT value FROM json_each(${this.p(JSON.stringify(values))}))`;
  }

  /** `col` starts with `prefix`, case-sensitive. Lengths count code points, as SQL substr does. */
  startsWith(col: string, prefix: string): string {
    if (this.d.name === "ch") return `startsWith(${col}, ${this.p(prefix)})`;
    return `substr(${col}, 1, ${lit([...prefix].length)}) = ${this.p(prefix)}`;
  }

  /** `col` holds `part`, case-sensitive. ClickHouse uses LIKE, which its n-gram indexes can answer. */
  contains(col: string, part: string): string {
    if (this.d.name === "ch") return `${col} LIKE ${this.p(`%${part.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)}`;
    return this.d.name === "pg" ? `strpos(${col}, ${this.p(part)}) > 0` : `instr(${col}, ${this.p(part)}) > 0`;
  }

  /** `table.col` holds `part`, the way trigram indexes can answer: FTS5 (3 or more characters), or LIKE for pg_trgm and ClickHouse. */
  textHas(table: string, col: string, part: string, alias = ""): string {
    if (this.d.name === "pg") return `${alias}${col} LIKE ${this.p(`%${part.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)}`;
    if (!this.d.fts || [...part].length < 3) return this.contains(`${alias}${col}`, part);
    return `${alias}rowid IN (SELECT rowid FROM ${table}_fts WHERE ${table}_fts MATCH ${this.p(`"${part.replaceAll('"', '""')}"`)})`;
  }

  /** `col` matches literal pieces with "any text" between them (null), case-sensitive. */
  matches(col: string, pieces: readonly (string | null)[]): string {
    if (this.d.name !== "sqlite") {
      const pattern = pieces.map((s) => (s === null ? "%" : s.replace(/[\\%_]/g, (c) => `\\${c}`))).join("");
      return `${col} LIKE ${this.p(pattern)}${likeEscape(this.d)}`;
    }
    const pattern = pieces.map((s) => (s === null ? "*" : s.replace(/[*?[]/g, (c) => `[${c}]`))).join("");
    return `${col} GLOB ${this.p(pattern)}`;
  }

  /** A boolean column as a condition. */
  isTrue(col: string): string {
    return this.d.name === "sqlite" ? `${col} = 1` : col;
  }
}

/** Text order that matches JavaScript string comparison. */
export const collate = (d: Dialect, col: string): string => (d.name === "pg" ? `${col} COLLATE "C"` : col);

/** ClickHouse parameter types, from the JavaScript value. */
export function chType(v: unknown): string {
  if (Array.isArray(v)) return v.length && v.every((x) => typeof x === "number") ? "Array(Float64)" : "Array(String)";
  if (typeof v === "number") return "Float64";
  if (typeof v === "boolean") return "Bool";
  return v === null || v === undefined ? "Nullable(String)" : "String";
}

/** The ESCAPE clause for LIKE; ClickHouse escapes with a backslash already. */
export const likeEscape = (d: Dialect): string => (d.name === "ch" ? "" : " ESCAPE '\\'");

/** Lowercase text the way JavaScript does for non-ASCII too, where the database can. */
export const lowerOf = (d: Dialect, expr: string): string => (d.name === "ch" ? `lowerUTF8(${expr})` : `lower(${expr})`);

/** A value as text. */
export const textOf = (d: Dialect, expr: string): string => (d.name === "ch" ? `toString(${expr})` : `CAST(${expr} AS TEXT)`);

/** The whole part of a non-negative expression. */
export const floorOf = (d: Dialect, expr: string): string => (d.name === "sqlite" ? `CAST(${expr} AS INTEGER)` : `FLOOR(${expr})`);

export const leastOf = (d: Dialect, a: string, b: string): string => (d.name === "sqlite" ? `min(${a}, ${b})` : `least(${a}, ${b})`);

export const greatestOf = (d: Dialect, a: string, b: string): string => (d.name === "sqlite" ? `max(${a}, ${b})` : `greatest(${a}, ${b})`);

/** `col` is one of the projects: `=` for one, so the sort key still narrows the read. */
export function projectsIn(q: SqlText, col: string, projects: readonly string[]): string {
  if (!projects.length) return "1 = 0";
  return projects.length === 1 ? `${col} = ${q.p(projects[0])}` : q.in(col, projects);
}

/** Scope conditions on a table with the dialect's project, organization, and env columns. */
export function scopeWhere(q: SqlText, scope: SqlScope, alias = ""): string[] {
  const out: string[] = [];
  if (scope.org !== undefined) {
    if (!q.d.org) throw new Error(`The ${q.d.name} tables have no organization column.`);
    out.push(`${alias}${q.d.org} = ${q.p(scope.org)}`);
  }
  if (scope.projects) out.push(projectsIn(q, `${alias}${q.d.project}`, scope.projects));
  if (scope.env) out.push(`${alias}env = ${q.p(scope.env)}`);
  return out;
}

/** A number from a row: drivers return counts as strings (pg bigint) and booleans as 0/1 (SQLite). */
export const num = (v: unknown): number => (typeof v === "number" ? v : Number(v ?? 0));

export const numOrNull = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));

export const strOrNull = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

export const boolOf = (v: unknown): boolean => v === true || v === 1 || v === "1" || v === "t" || v === "true";

export const whereOf = (conds: readonly string[]): string => (conds.length ? `WHERE ${conds.join(" AND ")}` : "");
