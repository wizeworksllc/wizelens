// A small ClickHouse client over its HTTP interface: queries with typed parameters, commands, and JSON-rows inserts.
import { randomUUID } from "node:crypto";
import { type Limiter, sharedLimiter } from "./limiter.js";

export interface ChOptions {
  /** `http(s)://user:password@host:8123/database`. */
  url: string;
  /** Per call. Default 30 s. */
  timeoutMs?: number;
  /** Settings sent with every call, for example the organization a reader's row policies read. */
  settings?: Record<string, string>;
  /** The cap on calls in flight. Default: the one limiter the whole process shares (WIZELENS_CLOUD_CLICKHOUSE_CONCURRENCY, default 24). */
  limiter?: Limiter;
}

export interface ChClient {
  readonly database: string;
  /** Rows of a SELECT. `params` are p1, p2, ... in order, for `{pN:Type}` placeholders. */
  query<T = Record<string, unknown>>(sql: string, params?: readonly unknown[]): Promise<T[]>;
  /** A statement without rows (DDL, DELETE, INSERT ... SELECT). */
  command(sql: string, params?: readonly unknown[], settings?: Record<string, string>): Promise<void>;
  /** Rows as JSON lines into `INSERT INTO <target> FORMAT JSONEachRow`; the target may be `t SELECT ... FROM input(...)`. With an `insert_deduplication_token`, a dropped call is sent again and ClickHouse keeps one copy. */
  insert(target: string, rows: readonly object[], settings?: Record<string, string>): Promise<void>;
  ping(): Promise<boolean>;
}

/** A parameter as ClickHouse reads it from the URL: arrays as ClickHouse literals, null as \N. */
function paramText(v: unknown): string {
  if (v === null || v === undefined) return "\\N";
  if (Array.isArray(v)) return `[${v.map((x) => (typeof x === "number" ? String(x) : `'${String(x).replace(/[\\']/g, (c) => `\\${c}`)}'`)).join(",")}]`;
  if (typeof v === "boolean") return v ? "true" : "false";
  return String(v);
}

interface Endpoint {
  base: string;
  headers: Record<string, string>;
  database: string;
  settings?: Record<string, string>;
  limiter: Limiter;
}

function endpointOf(url: string): Omit<Endpoint, "limiter"> {
  const u = new URL(url);
  const database = decodeURIComponent(u.pathname.replace(/^\//, "")) || "default";
  const headers: Record<string, string> = { "X-ClickHouse-User": decodeURIComponent(u.username || "default"), "X-ClickHouse-Database": database };
  if (u.password) headers["X-ClickHouse-Key"] = decodeURIComponent(u.password);
  return { base: `${u.protocol}//${u.host}/`, headers, database };
}

// Column statistics stay off: they gave nothing here, and one read failed with UNKNOWN_CODEC while loading them under load.
const SETTINGS = {
  prefer_column_name_to_alias: "1", output_format_json_quote_64bit_integers: "0", output_format_json_quote_denormals: "0", date_time_output_format: "iso",
  use_statistics: "0", use_statistics_for_part_pruning: "0", allow_statistics_optimize: "0",
};

const codeOf = (err: unknown) => (err as { cause?: { code?: string } }).cause?.code;
const refused = (err: unknown) => codeOf(err) === "ECONNREFUSED";
/** The server closed a kept-alive connection as the call went out: the call may or may not have run. */
const dropped = (err: unknown) => ["UND_ERR_SOCKET", "ECONNRESET", "EPIPE"].includes(codeOf(err) ?? "");

/** One fetch with a timer that is always cleared, so no timer outlives the call. */
async function fetchOnce(url: string, init: RequestInit, timeoutMs: number): Promise<{ status: number; ok: boolean; text: string }> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error(`ClickHouse did not answer in ${timeoutMs} ms`)), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    return { status: res.status, ok: res.ok, text: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

/** A refused connection never reached the server, so even an insert is safe to send again; a dropped one only when `again` (reads, and inserts with a deduplication token). */
async function send(url: string, init: RequestInit, timeoutMs: number, again = false): Promise<{ status: number; ok: boolean; text: string }> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetchOnce(url, init, timeoutMs);
    } catch (err) {
      if (!(refused(err) || (again && dropped(err))) || attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
    }
  }
}

async function call(e: Endpoint, body: string, query: Record<string, string>, timeoutMs: number, again = false): Promise<string> {
  const qs = new URLSearchParams({ ...SETTINGS, ...e.settings, ...query });
  const res = await e.limiter.run(() => send(`${e.base}?${qs.toString()}`, { method: "POST", headers: e.headers, body }, timeoutMs, again));
  if (!res.ok) throw new Error(`ClickHouse ${res.status}: ${res.text.slice(0, 500)}`);
  return res.text;
}

/** Runs one call; when the cloud traces itself, as a query span with its SQL. */
export type ChTracer = <T>(sql: string, params: readonly unknown[], fn: () => Promise<T>) => Promise<T>;
const untraced: ChTracer = (_sql, _params, fn) => fn();
let tracer: ChTracer = untraced;

/** Trace every ClickHouse call from now on, or stop with null. */
export function traceClickHouse(t: ChTracer | null): void {
  tracer = t ?? untraced;
}

const paramsOf = (params: readonly unknown[]) => Object.fromEntries(params.map((v, i) => [`param_p${i + 1}`, paramText(v)]));

/** ClickHouse refuses an address over 1 MB, and URL encoding can triple a text: parameters longer than this go in the body. */
const URL_PARAMS_MAX = 32_000;

/** The statement and its parameters as form fields. Built by hand: FormData changes line breaks, which SQL texts have. */
function formOf(sql: string, fields: Record<string, string>): { body: string; type: string } {
  const edge = `wl-${randomUUID()}`;
  const part = ([name, value]: [string, string]) => `--${edge}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  return { body: `${Object.entries({ query: sql, ...fields }).map(part).join("")}--${edge}--\r\n`, type: `multipart/form-data; boundary=${edge}` };
}

/** A read: short parameters in the address, long ones in the body. */
function read(e: Endpoint, sql: string, params: readonly unknown[], timeoutMs: number): Promise<string> {
  const fields = paramsOf(params);
  const size = Object.values(fields).reduce((n, v) => n + v.length, 0);
  if (size <= URL_PARAMS_MAX) return call(e, sql, fields, timeoutMs, true);
  const { body, type } = formOf(sql, fields);
  return call({ ...e, headers: { ...e.headers, "Content-Type": type } }, body, {}, timeoutMs, true);
}

/** A client for one database. Nothing connects until the first call. */
export function chClient(o: ChOptions): ChClient {
  const e: Endpoint = { ...endpointOf(o.url), settings: o.settings, limiter: o.limiter ?? sharedLimiter() };
  const timeout = o.timeoutMs ?? 30_000;
  return {
    database: e.database,
    async query<T>(sql: string, params: readonly unknown[] = []) {
      const text = await tracer(sql, params, () => read(e, `${sql}\nFORMAT JSONEachRow`, params, timeout));
      return text.split("\n").filter(Boolean).map((line) => JSON.parse(line) as T);
    },
    async command(sql, params = [], settings = {}) {
      await tracer(sql, params, () => call(e, sql, { ...paramsOf(params), ...settings }, timeout));
    },
    async insert(target, rows, settings = {}) {
      if (rows.length === 0) return;
      const body = rows.map((r) => JSON.stringify(r)).join("\n");
      const query = `INSERT INTO ${target} FORMAT JSONEachRow`;
      await tracer(query, [], () => call(e, body, { query, ...settings }, timeout, !!settings.insert_deduplication_token));
    },
    async ping() {
      try {
        return (await fetchOnce(`${e.base}ping`, {}, 5_000)).ok;
      } catch {
        return false;
      }
    },
  };
}
