// The words and screenshot details of /tracing. Every number comes from the RocketEase screenshots in public/shots/tracing.

// Where a screenshot zooms to: the point (0-1 of the image), the scale, and the row to outline, in % of the image.
export type Focus = { x: number; y: number; scale: number; ring: [left: number, top: number, width: number, height: number]; tag: string };

export type Shot = {
  src: string;
  width: number;
  height: number;
  bar: string;
  alt: string;
  source: [string, string?];
  caption: string;
  focus?: Focus;
};

export const HERO_SHOT: Shot = {
  src: "/shots/tracing/trace.webp", width: 2880, height: 1800,
  bar: "app.wizelens.com/_wizelens/#/traces/d5bb3fbc…",
  alt: "WizeLens trace page: one request, 1.98 s total, 1.88 s on the server, 146 ms in the database, 32 spans, 15 queries, 3 calls out, with two duplicate queries, one slow query and one security risk flagged",
  source: ["RocketEase · production", "Nov 28, 2026"],
  caption: "This is our own app. Someone asked RocketEase to write captions for three networks, and it took 1.98 s. WizeLens showed us why without being asked: 1.74 s of it was waiting on the AI service, and one query ran three times.",
  focus: { x: 0.35, y: 0.47, scale: 1.7, ring: [17.5, 44.5, 81, 5], tag: "The same query ran 3 times" },
};

export const TIMELINE_SHOT: Shot = {
  src: "/shots/tracing/timeline.webp", width: 2268, height: 1666,
  bar: "Timeline, 32 spans, all open",
  alt: "The trace timeline, expanded: browser fetch, server request, session hooks, 15 SQL rows, three parallel calls to an AI service of about 1.7 s each, and three inserts at the end",
  source: ["RocketEase · production", "the same trace, opened"],
  caption: "The answer is on the screen: 1.74 s of the 1.98 s went to the AI service. The database took 146 ms, so tuning SQL would have saved almost nothing.",
};

export const MAP_SHOT: Shot = {
  src: "/shots/tracing/map.webp", width: 2434, height: 2000,
  bar: "app.wizelens.com/_wizelens/#/services",
  alt: "WizeLens Services page: four RocketEase services online in production, and a dependency map from the web app to rocketease-platform and rocketease-web, and from the services to postgresql, api.linkedin.com, graph.facebook.com, open.tiktokapis.com, Azure storage and an AI service, each line labelled with calls and p95",
  source: ["RocketEase · production", "last 24 hours"],
  caption: "Each line is real traffic, labelled with the number of calls and the p95 time. A yellow dot marks a service that is degraded, so you see where to look first.",
  focus: { x: 0.645, y: 0.425, scale: 1.9, ring: [46.5, 40, 36, 5], tag: "959 calls to Postgres, p95 12 ms" },
};

export const INSIGHTS_SHOT: Shot = {
  src: "/shots/tracing/insights.webp", width: 2434, height: 2000,
  bar: "app.wizelens.com/_wizelens/#/insights",
  alt: "WizeLens Insights page for RocketEase, last 7 days: 36 insights, 3 high impact, 23.0 s involved; the top rows are a render bottleneck of 2.7 s, excessive fetch requests making 8 similar calls, and a repeated query on workspace_membership",
  source: ["RocketEase · production", "last 7 days"],
  caption: "In one week on RocketEase, WizeLens found 36 problems. Three are high impact. The top one is a page that takes 2.7 s to render, with the reasons listed next to it.",
  focus: { x: 0.32, y: 0.63, scale: 1.7, ring: [12.5, 57.2, 39, 11.8], tag: "Slow render, 2.7 s, with the reasons" },
};

export const HUD_SHOT: Shot = {
  src: "/shots/tracing/hud.webp", width: 2880, height: 2000,
  bar: "localhost:5001/app/…/home",
  alt: "RocketEase Home page running locally with the WizeLens HUD open: 240 ms total, 208 ms server, 61 ms database, 49 ms render, 21 SQL queries, one duplicate-query insight, two missing security headers, and Web Vitals LCP 240 ms, INP 24 ms, CLS 0.000",
  source: ["RocketEase · on a laptop"],
  caption: "We opened the RocketEase Home page on a laptop. The card had already found a count query that runs twice on every load.",
  focus: { x: 0.83, y: 0.89, scale: 1.8, ring: [67, 83.3, 32, 15.3], tag: "The card turned yellow: 1 insight" },
};

// The steps beside the timeline. top/height place each step's rows on the screenshot, in %.
export type Step = { id: string; kind: "net" | "server" | "db" | "other"; title: string; body: string; code?: string; time: string; top: number; height: number };

export const STEPS: Step[] = [
  { id: "click", kind: "net", title: "The click", body: "The browser sends the fetch with a {code} header.", code: "traceparent", time: "WEB 1.98 s", top: 0, height: 3.1 },
  { id: "server", kind: "server", title: "The server", body: "Next.js takes the request. The session check takes 1.3 ms.", time: "IN 1.88 s", top: 3.1, height: 28.1 },
  { id: "db", kind: "db", title: "The database", body: "15 queries. One is slow: {code}.", code: "SELECT channel", time: "SQL 146 ms in total", top: 31.2, height: 37.4 },
  { id: "ai", kind: "other", title: "Three AI calls at once", body: "One caption per network, sent at the same time.", time: "OUT 1.69 to 1.73 s each", top: 68.6, height: 18.8 },
  { id: "saved", kind: "db", title: "The usage is saved", body: "Three inserts record what each caption cost.", time: "SQL 3.4 to 4.5 ms each", top: 87.4, height: 9.4 },
];

export const JOIN_STEPS: { title: string; body: string; code?: string }[] = [
  { title: "Capture", body: "Each service records its requests, HTTP calls, database calls, logs, and errors as OpenTelemetry spans." },
  { title: "Link", body: "The W3C {code} header carries one trace id from the browser through every hop.", code: "traceparent" },
  { title: "Discover", body: "Each answer says where its WizeLens lives, in {code}. Callers find the next service by themselves.", code: "X-WizeLens-Endpoint" },
  { title: "Join", body: "Open a trace, and the service you look at pulls the matching parts from every service below it." },
];

export const CAPTURE: { part: string; dotnet: string; node?: string }[] = [
  { part: "Incoming requests", dotnet: "ASP.NET Core", node: "Express, Fastify, Koa, Hono, Next.js, node:http" },
  { part: "Calls out", dotnet: "HttpClient, gRPC", node: "fetch, node:http (axios, got, AWS SDK), gRPC" },
  { part: "Databases", dotnet: "EF Core, Dapper, ADO.NET, Redis, MongoDB, Elasticsearch", node: "pg, postgres.js, mysql2, SQLite, Prisma, TypeORM, Drizzle" },
  { part: "Queues", dotnet: "RabbitMQ, Azure Service Bus, MassTransit, Kafka", node: "amqplib, KafkaJS, Service Bus" },
  { part: "Logs and errors", dotnet: "ILogger, Serilog, NLog", node: "console, pino, winston, bunyan, and more" },
  { part: "Browser", dotnet: "Fetch spans, page loads, Web Vitals, hydration, React renders, and browser errors mapped back with source maps" },
];
