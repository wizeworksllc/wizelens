import type { CloudApp } from "../app.js";
import { type DigestMail, digest } from "../mail/emails-digest.js";
import { renderMail } from "../mail/templates.js";
import { stopUrl } from "../mail/unsubscribe.js";
import { type DigestPeriod, digestPrefsOf } from "../repo/mail-prefs.js";
import { type DigestData, digestData } from "./digest-data.js";
import { VISIBLE_TO_MEMBER } from "../repo/project-roles.js";
import { KEEP_DAYS } from "../repo/settings.js";

interface Local {
  date: string;
  month: string;
  weekday: number;
  day: number;
  hour: number;
}

/** The date and hour in a time zone. Unknown zones count as UTC. */
export function localOf(ms: number, timeZone: string): Local {
  const fmt = (tz: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(new Date(ms));
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = fmt(timeZone);
  } catch {
    parts = fmt("UTC");
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(get("weekday")) + 1;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, month: `${get("year")}-${get("month")}`, weekday, day: Number(get("day")), hour: Number(get("hour")) };
}

/** Digests due at this local time, each with the key that makes it go out once: every day, on Mondays, on the 1st. */
export function dueKeys(l: Local, hour: number): [DigestPeriod, string][] {
  if (l.hour < hour) return [];
  const due: [DigestPeriod, string][] = [["daily", `D:${l.date}`]];
  if (l.weekday === 1) due.push(["weekly", `W:${l.date}`]);
  if (l.day === 1) due.push(["monthly", `M:${l.month}`]);
  return due;
}

interface Person {
  id: string;
  email: string;
  time_zone: string | null;
  digest_hour: number | null;
}

interface ProjectRow {
  id: string;
  org_id: string;
  name: string;
  org: string;
  retention_days: number;
}

/** Claim these digests in one statement, so only one instance sends each, and Monday's two stay together. */
async function claim(app: CloudApp, userId: string, due: Due[]): Promise<DigestPeriod[]> {
  const rows = await app.db.query<{ period: DigestPeriod }>(
    `INSERT INTO digest_mails (user_id, period, period_key, sent_ms) SELECT $1::text, d.period, d.key, $4::float8 FROM unnest($2::text[], $3::text[]) AS d (period, key)
     ON CONFLICT DO NOTHING RETURNING period`,
    [userId, due.map((d) => d.period), due.map((d) => d.key), app.config.now()],
  );
  return rows.map((r) => r.period);
}

type Cache = Map<string, Promise<DigestData | null>>;

interface Due {
  period: DigestPeriod;
  key: string;
  projects: ProjectRow[];
}

type Numbers = Pick<DigestMail, "projects" | "quiet" | "short">;

/** Each project's numbers, one project at a time to go easy on the stats database. */
async function numbersOf(app: CloudApp, { period, projects }: Due, cache: Cache): Promise<Numbers> {
  const out: Numbers = { projects: [], quiet: [], short: [] };
  for (const p of projects) {
    const id = `${p.id}:${period}`;
    if (!cache.has(id)) cache.set(id, digestData(app.db, app.telemetry, { id: p.id, orgId: p.org_id }, p.retention_days, period, app.config.now()));
    const data = await cache.get(id)!;
    if (!data) out.short.push(p.name);
    else if (data.empty) out.quiet.push(p.name);
    else out.projects.push({ id: p.id, name: p.name, url: `${app.baseUrl()}/_wizelens/#/?project=${encodeURIComponent(p.id)}`, data });
  }
  return out;
}

/** The emails to send: one per period, and on Mondays the daily digest goes inside the weekly one. */
async function mailsFor(app: CloudApp, who: Person, due: Due[], cache: Cache): Promise<DigestMail[]> {
  const parts = [];
  for (const d of due) parts.push({ due: d, n: await numbersOf(app, d, cache) });
  const filled = parts.filter((p) => p.n.projects.length > 0);
  const daily = filled.find((p) => p.due.period === "daily");
  const inWeekly = daily && filled.some((p) => p.due.period === "weekly");
  return filled
    .filter((p) => p !== daily || !inWeekly)
    .map(({ due: { period, projects }, n }) => {
      const day = period === "weekly" ? daily : undefined;
      const total = new Set([...projects, ...(day?.due.projects ?? [])].map((p) => p.id)).size;
      const links = { app: `${app.baseUrl()}/_wizelens/`, stop: stopUrl(app, who.id, { period }) };
      return { period, ...n, ...(day && { day: day.n.projects }), total, links };
    });
}

/** The projects a person can see. The organization is in the name only when there is more than one. */
async function projectsOf(app: CloudApp, userId: string): Promise<ProjectRow[]> {
  const rows = await app.db.query<ProjectRow>(
    `SELECT p.id, p.org_id, p.name, o.name AS org, ${KEEP_DAYS} AS retention_days FROM members m JOIN orgs o ON o.id = m.org_id JOIN projects p ON p.org_id = o.id
     WHERE m.user_id = $1 AND ${VISIBLE_TO_MEMBER} ORDER BY p.name`,
    [userId],
  );
  const orgs = new Set(rows.map((r) => r.org_id)).size;
  return orgs > 1 ? rows.map((r) => ({ ...r, name: `${r.name} (${r.org})` })) : rows;
}

async function digestsFor(app: CloudApp, who: Person, cache: Cache): Promise<void> {
  const keys = dueKeys(localOf(app.config.now(), who.time_zone ?? "UTC"), who.digest_hour ?? 8);
  if (keys.length === 0) return;
  const projects = await projectsOf(app, who.id);
  const choice = await digestPrefsOf(app.db, who.id);
  const due = keys.map(([period, key]): Due => ({ period, key, projects: projects.filter((p) => choice(p.id)[period]) })).filter((d) => d.projects.length > 0);
  if (due.length === 0) return;
  const claimed = await claim(app, who.id, due);
  const mine = due.filter((d) => claimed.includes(d.period));
  try {
    for (const mail of await mailsFor(app, who, mine, cache)) app.mailer.send(renderMail(who.email, digest(mail)));
  } catch (err) {
    // Nothing went out yet: give the claims back, so the next run tries again.
    for (const d of mine) await app.db.query("DELETE FROM digest_mails WHERE user_id = $1 AND period = $2 AND period_key = $3", [who.id, d.period, d.key]);
    throw err;
  }
}

/** Send the digests that are due now. People with digests off, and unconfirmed addresses when mail is real, get none. */
export async function sendDigests(app: CloudApp): Promise<void> {
  const people = await app.db.query<Person>(
    `SELECT u.id, u.email, p.time_zone, p.digest_hour FROM users u LEFT JOIN mail_prefs p ON p.user_id = u.id
     WHERE COALESCE(p.digests, TRUE) AND (u.email_verified OR NOT $1)`,
    [app.mailer.live],
  );
  const cache: Cache = new Map();
  for (const who of people) await digestsFor(app, who, cache).catch((err: unknown) => console.error(`[wizelens-cloud] digest for ${who.id} failed:`, err));
}

