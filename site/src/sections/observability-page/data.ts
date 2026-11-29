// The words and screenshots of /observability. Facts from content/docs (logs, uptime, kubernetes, dashboard); numbers from production, Nov 2026.
import type { Shot } from "@/sections/feature/types";

export const LOGS_SHOT: Shot = {
  src: "/shots/observability/logs.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/logs?level=warn",
  alt: "The WizeLens Logs page for RocketEase, warnings and up for 7 days: 41 lines. The top line is an error from Web App, the browser: Server Action was not found on the server. Its Request column links to the page view /app/{}/create.",
  source: ["RocketEase · production", "last 7 days"],
  caption: "RocketEase's warnings and errors for a week. The top line came from a user's browser. Next.js could not find a server action, which usually means the tab was older than the last deploy. The line links to the page view it happened in.",
  focus: { x: 0.577, y: 0.654, scale: 1.3, ring: [17.5, 58.9, 80.4, 13.1], tag: "A browser's error, with its page view" },
};

export const UPTIME_SHOT: Shot = {
  src: "/shots/observability/uptime.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/uptime",
  alt: "The WizeLens Uptime page for RocketEase: 1 check, RocketEase Web, GET https://rocketease.com, 99.94% over 30 days, 346 ms, certificate 57 days. Below it, resolved incidents of 4 to 5 minutes, most of them Timed out after 10 s, waiting for the first byte.",
  source: ["RocketEase · production", "last 30 days"],
  caption: "One check calls rocketease.com every 5 minutes from the cloud. Each time the site stopped answering, WizeLens wrote down when, for how long, and why. The certificate has 57 days left.",
  focus: { x: 0.578, y: 0.8, scale: 1.2, ring: [17.7, 60.5, 80.2, 39], tag: "Every outage, how long, and why" },
};

export const SERVICES_SHOT: Shot = {
  src: "/shots/observability/services.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/services",
  alt: "The WizeLens Services page for RocketEase: 15 services. Postgres, the web, platform, and worker services, the browser app, and the outside hosts they call, such as graph.facebook.com, api.linkedin.com, and open.tiktokapis.com. rocketease-worker and graph.facebook.com are marked Degraded.",
  source: ["RocketEase · production", "last 7 days"],
  caption: "RocketEase in one list. Its own services, the browser, 2 databases, and the 8 outside hosts it calls. WizeLens found every one in the traces. A row turns Degraded when its slowest 5% of calls take more than 1 s, or 1% of them fail.",
  focus: { x: 0.578, y: 0.63, scale: 1.2, ring: [17.7, 59.5, 80.2, 7.6], tag: "Facebook's API, slower than it should be" },
};

export const HOSTS_SHOT: Shot = {
  src: "/shots/observability/hosts.webp", width: 2880, height: 1480,
  bar: "app.wizelens.com/_wizelens/#/hosts",
  alt: "The WizeLens Hosts page for the WizeWorks cluster: 3 AKS nodes with CPU, memory, disk, and network. The busiest node, at 52% CPU, runs admin, api-graphql, api-mcp, api-rest, mcp-site, and site.",
  source: ["WizeWorks · production", "last 7 days"],
  caption: "The WizeWorks cluster on AKS, read by the standard OpenTelemetry Collector. Each host shows its CPU, memory, fullest disk, and network, and the services that run on it.",
  focus: { x: 0.578, y: 0.845, scale: 1.25, ring: [17.8, 77.4, 80.2, 13.6], tag: "Which services run on which node" },
};

export const ERRORS_SHOT: Shot = {
  src: "/shots/observability/errors.webp", width: 2880, height: 2840,
  bar: "app.wizelens.com/_wizelens/#/errors/rocketease-worker|ProviderError|…",
  alt: "One WizeLens error group in RocketEase: ProviderError, An unexpected error has occurred. Please retry your request later. Service rocketease-worker, first seen Nov 11, last seen Nov 24, 6 occurrences on 1 endpoint, process insights.ingest. The stack trace runs from mapGraphError in providers/src/meta/graph.ts up to the insights job.",
  source: ["RocketEase · production", "last 30 days"],
  caption: "Facebook's Graph API told RocketEase's insights job that an unexpected error had occurred, 6 times in 30 days. WizeLens made it one group, with the stack that shows where the answer was turned into an error, and Resolve, Ignore, and assign at the top.",
  focus: { x: 0.578, y: 0.79, scale: 1.15, ring: [17.6, 77.3, 80.4, 21.9], tag: "From Meta's answer to the job that asked" },
};

type Item = { title: string; body: string; code?: string };

export const LOGS: Item[] = [
  { title: "Read with no code", body: "ILogger, Serilog, NLog, console, pino, winston, and OpenTelemetry logs. The browser's console too." },
  { title: "Outside a request", body: "Lines from startup, jobs, and timers are kept with their service and level." },
  { title: "Patterns", body: "Lines that differ only in numbers, ids, and quoted values become one pattern, with a count and a trend." },
  { title: "Charts and alerts", body: "Save a search to chart its lines over time. Alert when it matches more lines than you expect." },
];

export const UPTIME: Item[] = [
  { title: "Any URL", body: "Every 1 to 60 minutes, with the method, headers, status, and text you expect." },
  { title: "Certificates", body: "A warning 14 days before a TLS certificate ends." },
  { title: "A run is a request", body: "A failed run is an error with a log line, so search, alerts, and the Errors page already know it." },
  { title: "Status page", body: "Share an unguessable, read-only link with uptime and incidents. URLs and errors stay private." },
];

export const METRICS: Item[] = [
  { title: ".NET", body: "The runtime, ASP.NET Core, HttpClient, and every Meter you add. CPU, memory, GC, and the thread pool." },
  { title: "Node", body: "CPU, memory, the V8 heap, event loop delay, and GC pauses, every 10 seconds." },
  { title: "OpenTelemetry", body: "Java, Python, Go, and any other app that sends OTLP metrics to the hub or the cloud." },
  { title: "Your own", body: "Chart any metric, split it by any attribute, and alert on it." },
];

export const ERRORS: Item[] = [
  { title: "One cause, one group", body: "Numbers, ids, and uuids in a message do not split a group. A browser error groups by the first line of your own code." },
  { title: "Resolve it", body: "A resolved group that comes back is marked Regressed, so a fix that did not work is never quiet." },
  { title: "New in a release", body: "Pick a version to see only the errors it brought in." },
  { title: "Critical first", body: "A group is critical when its request answered 5xx or wrote a critical log line." },
];
