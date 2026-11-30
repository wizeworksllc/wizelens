// The words and screenshots of /insights. Rules from content/docs/insights.md and problems.md; numbers from RocketEase production, Nov 2026.
import type { Shot } from "@/sections/feature/types";

export const LIST_SHOT: Shot = {
  src: "/shots/insights/insights.webp", width: 2880, height: 1800,
  bar: "app.wizelens.com/_wizelens/#/insights",
  alt: "The WizeLens Insights page for RocketEase: 39 insights ranked by impact, with Excessive fetch requests open beside the list. Pattern GET api.linkedin.com/rest/organizations/{}, seen in 5 requests, 40 repeats, 8.03 s involved.",
  source: ["RocketEase · production", "last 24 hours"],
  caption: "Nobody asked for this list. WizeLens built it from RocketEase's own traffic and put the costliest problems first. The open one is a loop of calls to LinkedIn.",
  focus: { x: 0.842, y: 0.835, scale: 1.8, ring: [71, 74.6, 26.3, 20.8], tag: "40 calls to LinkedIn, 8.03 s" },
};

export const TRACE_SHOT: Shot = {
  src: "/shots/insights/trace.webp", width: 2268, height: 1770,
  bar: "app.wizelens.com/_wizelens/#/traces/f73550cad35bd276ecd963b8b535a89d",
  alt: "One RocketEase trace, POST accounts/select, 2.36 s. After a few SQL queries it calls api.linkedin.com/rest/organizations eight times, each call starting when the one before it ends.",
  source: ["RocketEase · production", "one request"],
  caption: "Connecting a LinkedIn page. The request asks LinkedIn about each organization in turn, and each call waits for the one before it. The 8 calls take 1.37 s of the 2.36 s.",
  focus: { x: 0.8, y: 0.66, scale: 1.25, ring: [60.5, 50, 39, 47], tag: "Each call waits for the last" },
};

export const PROBLEMS_SHOT: Shot = {
  src: "/shots/insights/problems.webp", width: 2880, height: 1800,
  bar: "app.wizelens.com/_wizelens/#/problems",
  alt: "The WizeLens Problems page for RocketEase: 1 ongoing problem, 24 in 7 days, 63 anomalies. The ongoing card reads p95 duration above normal on rocketease-worker and 3 more, 20 anomalies, with a new error as its suspected cause.",
  source: ["RocketEase · production", "last 7 days"],
  caption: "Google's mail servers began to answer RocketEase with 421 Try again later. The worker's p95 rose from a normal 0.9 s to 3.2 s. WizeLens put 20 anomalies on 4 services into one card and named the new error.",
  focus: { x: 0.578, y: 0.555, scale: 1.22, ring: [19, 45.6, 77.6, 19.8], tag: "20 anomalies, 1 card, 1 cause" },
};

export type Rule = { name: string; when: string; fix: string };

export const RULES: Rule[] = [
  { name: "N+1 query", when: "The same SQL statement runs 5 or more times in one trace, whatever its parameters.", fix: "Load the rows with one query, using a join, IN (…), or your ORM's include." },
  { name: "N+1 HTTP call", when: "5 or more outgoing calls with the same method, host, and path shape. /orders/1 and /orders/2 count as the same.", fix: "Add a batch endpoint, or ask for everything in one call." },
  { name: "Duplicate query", when: "The same statement with the same parameters runs 2 or more times in one trace.", fix: "Keep the first result, or cache it for the request." },
  { name: "Slow query", when: "One query takes 100 ms or more.", fix: "Read the query plan. Add an index, or ask for fewer rows." },
  { name: "Database wait", when: "3 or more slow queries that overlap in time. They count once, because they waited together.", fix: "Look for locks, a full connection pool, or a busy database." },
  { name: "Render problems", when: "A page renders a component too often, hydrates slowly, loads slow images, or shifts its layout.", fix: "Send less JavaScript, give images a size, and keep props stable." },
];

export const FIX: { title: string; body: string }[] = [
  { title: "Why it matters", body: "Every call pays the network and LinkedIn's own work, and the next call waits for it. More organizations make the request slower." },
  { title: "How to fix it", body: "Ask for many ids in one call. Or cache the answers for the request. Or, if the calls cannot be merged, run them at the same time." },
  { title: "How to check", body: "Open View example trace before and after the change. The 8 rows should become one, and new traces stop showing the insight." },
];

export const TRACK: { title: string; body: string }[] = [
  { title: "Mark fixed", body: "Mark it fixed when the code changes. If the pattern comes back, the insight opens again as Regressed." },
  { title: "Dismiss", body: "When a pattern is on purpose, hide it for 1 hour, 1 day, 1 week, or for good." },
  { title: "New in a release", body: "Pick a service and a version to see only the insights that release brought in." },
  { title: "Assign and export", body: "In the cloud, give an insight to someone on your team. Export the list as CSV." },
];

export const CAUSES: { title: string; body: string }[] = [
  { title: "New release", body: "A service began to send a new version just before the problem, and not in the week before." },
  { title: "New error", body: "An error group that did not happen in the week before started with the problem." },
  { title: "Query", body: "A query got slower, fails more, or runs far more often than normal." },
  { title: "Downstream service", body: "A service the others call, and that calls none of them, is above normal too." },
];

export const WHERE: { title: string; body: string; code?: string }[] = [
  { title: "In the HUD", body: "While you build, the corner of your page counts the insights of the request you just made." },
  { title: "On the trace", body: "Each trace lists its own insights, so the pattern and its rows are on one page." },
  { title: "On the Insights page", body: "Every insight, ranked by impact, with filters for service, release, area, and status." },
  { title: "In your AI tools", body: "Claude and other agents ask for them over MCP, with {code} and list_problems.", code: "find_n_plus_one" },
];
