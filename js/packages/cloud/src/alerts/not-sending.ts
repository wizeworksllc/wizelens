// "Services not sending": add-on services that sent in the last day, then nothing for the rule's window. Read from service_minutes.
import type { AlertNoticeState, AlertRule } from "@wizeworks/lens-core/internal";
import type { Queryable } from "../db/db.js";

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

/** One quiet sender, and the end of the last minute it sent in. */
export interface QuietService {
  service: string;
  environment: string;
  lastMs: number;
}

/** Only add-ons: they send a heartbeat every 10 s, so silence means stopped. Browser pages and OTLP apps go quiet when idle. */
const QUIET_SQL = `
  SELECT m.service, m.environment, MAX(m.minute_ms) AS last FROM service_minutes m
  WHERE m.project_id = $1 AND m.minute_ms >= $2 AND ($3::text IS NULL OR m.service = $3) AND ($4::text IS NULL OR m.environment = $4)
    AND m.service <> 'browser'
    AND EXISTS (SELECT 1 FROM services s WHERE s.project_id = m.project_id AND s.service = m.service AND s.environment = m.environment AND s.via = 'addon')
  GROUP BY m.service, m.environment HAVING MAX(m.minute_ms) + ${MINUTE_MS} <= $5
  ORDER BY m.service, m.environment`;

/** Senders of the rule's scope that sent in the day before now, but nothing in the last `windowMs`. */
export async function quietServices(q: Queryable, rule: Pick<AlertRule, "projectId" | "service" | "env" | "windowMs">, now: number): Promise<QuietService[]> {
  const rows = await q.query<{ service: string; environment: string; last: number }>(QUIET_SQL, [rule.projectId, now - DAY_MS, rule.service || null, rule.env || null, now - rule.windowMs]);
  return rows.map((r) => ({ service: r.service, environment: r.environment, lastMs: Number(r.last) + MINUTE_MS }));
}

const nameOf = (s: QuietService) => (s.environment ? `${s.service} (${s.environment})` : s.service);
const minutesAgo = (s: QuietService, now: number) => Math.max(1, Math.round((now - s.lastMs) / MINUTE_MS));

/** "2 services stopped sending: api (prod) 18 min ago, web (prod) 16 min ago", or "Every service is sending again". */
export function notSendingMessage(list: readonly QuietService[], state: AlertNoticeState, now: number): string {
  if (!list.length) return state === "test" ? "Alerts when an add-on service sends nothing, not even its heartbeat." : "Every service is sending again.";
  const names = list.slice(0, 5).map((s) => `${nameOf(s)} ${minutesAgo(s, now)} min ago`);
  const more = list.length > 5 ? `, and ${list.length - 5} more` : "";
  const lead = state === "remind" ? "Still not sending" : list.length === 1 ? "1 service stopped sending" : `${list.length} services stopped sending`;
  return `${lead}: ${names.join(", ")}${more}`;
}
