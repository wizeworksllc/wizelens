// Is a failed write the store being away (wait for it) or this batch being wrong (give it up)?

/** No answer at all: the connection was refused, dropped, or timed out. */
const NETWORK = /fetch failed|did not answer|socket hang up|Connection terminated|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|EPIPE|UND_ERR_/;
/** Postgres SQLSTATE classes that mean "not now": connection, resources, shutdown, conflict. */
const PG_NOT_NOW = /^(08|53|57|40)/;

/** True when the same write can work later without change. A ClickHouse 4xx is the batch's own fault. */
export function isOutage(err: unknown, depth = 0): boolean {
  if (depth > 3 || err === null || err === undefined) return false;
  const e = err as { message?: unknown; code?: unknown; cause?: unknown };
  const text = typeof e.message === "string" ? e.message : String(err);
  const status = /^ClickHouse (\d{3}):/.exec(text)?.[1];
  if (status) return Number(status) >= 500 || status === "429";
  const code = typeof e.code === "string" ? e.code : "";
  if (PG_NOT_NOW.test(code) || NETWORK.test(code) || NETWORK.test(text)) return true;
  return isOutage(e.cause, depth + 1);
}
