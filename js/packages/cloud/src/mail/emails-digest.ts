import { errorText, type Headline } from "@wizeworks/lens-core/internal";
import type { DigestData } from "../notify/digest-data.js";
import type { DigestPeriod } from "../repo/mail-prefs.js";
import { type Block, type Cell, type EmailContent, type EmailSection, list, note, type Stat, stats, text } from "./content.js";
import type { Tone } from "./theme.js";

const WORD: Record<DigestPeriod, { noun: string; vs: string }> = {
  daily: { noun: "day", vs: "vs the day before" },
  weekly: { noun: "week", vs: "vs last week" },
  monthly: { noun: "month", vs: "vs the 30 days before" },
};
/** Error rate points a project must go up before it needs a look. Smaller moves are noise. */
const ERRORS_UP_POINTS = 0.5;
const PER_LIST = 3;

const count = (v: number | null) => (v === null ? "–" : Math.round(v).toLocaleString("en-US"));
const ms = (v: number | null) => (v === null ? "–" : v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${Math.round(v)} ms`);
const pct = (v: number | null) => (v === null ? "–" : `${v.toFixed(v < 10 ? 1 : 0)}%`);
const some = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? "" : "s"}`;

export interface DigestProject {
  id: string;
  name: string;
  url: string;
  data: DigestData;
}

/** What one digest email covers. */
export interface DigestMail {
  period: DigestPeriod;
  /** Projects with traffic in this period or the one before it. */
  projects: DigestProject[];
  /** The last 24 hours, when the weekly email carries the daily digest too. */
  day?: DigestProject[];
  /** Names of projects with no traffic. */
  quiet: string[];
  /** Names of projects whose data is not kept as long as this digest covers. */
  short: string[];
  /** How many projects the person picked for this email. */
  total: number;
  links: { app: string; stop: string };
}

const fired = (d: DigestData) => d.alerts.reduce((n, a) => n + a.count, 0);
const errorsUp = (d: DigestData) => (d.errorRate.value ?? 0) - (d.errorRate.previous ?? 0) >= ERRORS_UP_POINTS;
const needsLook = (p: DigestProject) => fired(p.data) > 0 || errorsUp(p.data);

/** Requests and error rate over several projects; a busy project counts for more. */
function sum(projects: DigestProject[], pick: (h: Headline) => number | null) {
  const requests = projects.reduce((n, p) => n + (pick(p.data.requests) ?? 0), 0);
  const failed = projects.reduce((n, p) => n + (pick(p.data.requests) ?? 0) * (pick(p.data.errorRate) ?? 0), 0);
  return { requests, errorRate: requests ? failed / requests : null };
}

function errorStat(now: number | null, before: number | null): Stat {
  const base = { label: "Error rate", value: pct(now) };
  if (now === null || before === null) return base;
  if (pct(now) === pct(before)) return { ...base, change: "no change" };
  return { ...base, change: `was ${pct(before)}`, tone: now > before ? "bad" : "good" };
}

function totals(projects: DigestProject[], vs: string): Block {
  const now = sum(projects, (h) => h.value);
  const before = sum(projects, (h) => h.previous);
  const change = before.requests ? Math.round((now.requests / before.requests - 1) * 100) : null;
  const alerting = projects.filter((p) => fired(p.data) > 0);
  const on = alerting.length > 2 ? `on ${alerting.length} projects` : `on ${alerting.map((p) => p.name).join(" and ")}`;
  return stats([
    { label: "Requests", value: count(now.requests), ...(change !== null && { change: change === 0 ? `same ${vs}` : `${change > 0 ? "+" : "−"}${count(Math.abs(change))}% ${vs}` }) },
    errorStat(now.errorRate, before.errorRate),
    { label: "Alerts fired", value: count(alerting.reduce((n, p) => n + fired(p.data), 0)), ...(alerting.length && { change: on }) },
  ]);
}

function status(d: DigestData): { text: string; tone?: Tone } {
  if (fired(d)) return { text: some(fired(d), "alert"), tone: "bad" };
  if (errorsUp(d)) return { text: "Errors up", tone: "bad" };
  return d.requests.value ? { text: "Fine", tone: "good" } : { text: "No traffic" };
}

function allProjects(m: DigestMail): EmailSection {
  const rows = m.projects.map(({ name, url, data: d }): Cell[] => [
    { text: name, url },
    { text: count(d.requests.value) },
    { text: pct(d.errorRate.value), ...(errorsUp(d) && { tone: "bad" as const }) },
    { text: ms(d.p95Ms) },
    status(d),
  ]);
  const blocks: Block[] = [{ kind: "table", head: ["Project", "Requests", "Errors", "p95", "Status"], rows, phoneHide: 3 }];
  if (m.quiet.length) blocks.push(note(`No traffic: ${m.quiet.join(", ")}.`));
  if (m.short.length) blocks.push(note(`Data is not kept for a full ${WORD[m.period].noun}: ${m.short.join(", ")}.`));
  return { title: "All projects", blocks };
}

/** "Alert fired: Checkout errors. Error rate went from 1.1% to 1.8%." */
function why(d: DigestData): string {
  const names = d.alerts.map((a) => (a.count > 1 ? `${a.name} (${count(a.count)} times)` : a.name)).join(", ");
  const parts = names ? [`${fired(d) === 1 ? "Alert" : "Alerts"} fired: ${names}.`] : [];
  if (errorsUp(d)) parts.push(d.errorRate.previous === null ? `Error rate is ${pct(d.errorRate.value)}.` : `Error rate went from ${pct(d.errorRate.previous)} to ${pct(d.errorRate.value)}.`);
  return parts.join(" ");
}

const slowItem = (s: DigestData["slowest"][number]) => ({ text: s.endpoint, meta: `${ms(s.p95Ms)} · ${some(s.count, "call")}` });
const insightItem = (i: DigestData["insights"][number]) => ({ text: i.title, meta: some(i.occurrences, "request") });

function lookSection({ name, url, data: d }: DigestProject): EmailSection {
  const blocks: Block[] = [text(why(d))];
  if (d.errors.length) blocks.push(list("Top errors", d.errors.slice(0, PER_LIST).map((e) => ({ text: errorText(e).slice(0, 140), meta: some(e.count, "time") }))));
  if (d.slowest.length) blocks.push(list("Slowest endpoints (p95)", d.slowest.slice(0, PER_LIST).map(slowItem)));
  if (d.insights.length) blocks.push(list("Insights", d.insights.slice(0, PER_LIST).map(insightItem)));
  return { title: name, url, blocks };
}

/** Weekly and monthly: the slowest endpoint and the top insight of each project that is fine. */
function fineSection(projects: DigestProject[]): EmailSection[] {
  const lists = projects.map((p) => list(p.name, [...p.data.slowest.slice(0, 1).map(slowItem), ...p.data.insights.slice(0, 1).map(insightItem)]));
  const filled = lists.filter((b) => b.kind === "list" && b.items.length > 0);
  if (!filled.length) return [];
  return [{ title: "The other projects are fine", blocks: [text("The slowest endpoint (p95) and the top insight for each one."), ...filled] }];
}

function daySection(day: DigestProject[]): EmailSection {
  const look = day.filter(needsLook);
  return { title: "Last 24 hours", blocks: [totals(day, WORD.daily.vs), ...look.map((p) => text(`${p.name}: ${why(p.data)}`))] };
}

function headingOf(m: DigestMail, look: number): string {
  const only = m.total === 1 ? m.projects[0]!.name : null;
  if (only) return look ? `${only} needs a look.` : `Nothing needs a look in ${only}.`;
  return look ? `${look} of your ${m.total} projects ${look === 1 ? "needs" : "need"} a look.` : `Nothing needs a look in your ${m.total} projects.`;
}

/** One day, week, or month of all the person's projects: totals, a table, then details where something is wrong. */
export function digest(m: DigestMail): EmailContent {
  const w = WORD[m.period];
  const byTraffic = [...m.projects].sort((a, b) => (b.data.requests.value ?? 0) - (a.data.requests.value ?? 0));
  const look = byTraffic.filter(needsLook);
  const fine = byTraffic.filter((p) => !needsLook(p));
  const lookIds = new Set([...look, ...(m.day ?? []).filter(needsLook)].map((p) => p.id));
  const heading = headingOf(m, lookIds.size);
  const all = sum(m.projects, (h) => h.value);
  return {
    kind: "digest",
    subject: `${heading.slice(0, -1)}: your ${w.noun} on WizeLens`,
    preview: `${some(all.requests, "request")}, ${pct(all.errorRate)} errors.`,
    heading,
    tone: lookIds.size ? "warn" : "good",
    blocks: [totals(m.projects, w.vs)],
    sections: [
      ...(m.day ? [daySection(m.day)] : []),
      allProjects({ ...m, projects: [...look, ...fine] }),
      ...look.map(lookSection),
      ...(m.period === "daily" ? [] : fineSection(fine)),
    ],
    action: { label: "Open WizeLens", url: m.links.app },
    footer: `You get one ${m.period} digest for all your projects.${m.day ? " On Mondays the daily digest is in it." : ""} Pick which projects are in it on your Account page.`,
    unsubscribe: { label: `Stop the ${m.period} digest`, url: m.links.stop },
  };
}
