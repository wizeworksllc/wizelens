// The words and screenshot of /free. Plan facts come from sections/pricing (plans.ts, faqs.ts); history from the hub, cloud, and configuration docs.
import type { Shot } from "@/sections/feature/types";

export const REQUESTS_SHOT: Shot = {
  src: "/shots/free/requests.webp", width: 2880, height: 2000,
  bar: "localhost:5001/_wizelens/#/requests",
  alt: "The WizeLens Requests page inside RocketEase on a laptop, in development: 135 requests with their path, status, duration, SQL count, database time, and service.",
  source: ["RocketEase · on a laptop", "no account, no key"],
  caption: "Every request RocketEase served on a laptop, with its SQL count and database time. None of it needed an account, a key, or a card.",
  focus: { x: 0.6, y: 0.033, scale: 2, ring: [48.6, 1.4, 29.6, 3.8], tag: "In development, inside the app" },
};

// The three free ways to run it, one column each. Rows read across.
export const WAYS = ["Inside your app", "The local hub", "WizeLens Cloud Free"] as const;

export const ROWS: { label: string; cells: [string, string, string] }[] = [
  { label: "Price", cells: ["$0", "$0", "$0"] },
  { label: "Account", cells: ["None", "None", "One sign-up"] },
  { label: "Traces live", cells: ["In your app", "On your machine or team network", "At app.wizelens.com"] },
  { label: "History", cells: ["24 hours or 2,000 traces", "7 days", "14 days"] },
  { label: "Covers", cells: ["The service it runs in", "Every service you point at it", "Every service, up to 10 GB a month"] },
  { label: "People", cells: ["You", "Your team on the same network", "Unlimited users"] },
];

export const PLAN: { title: string; body: string }[] = [
  { title: "No price per person", body: "Every plan has unlimited users and MCP access for Claude and other agents. You pay for data and history, nothing else." },
  { title: "10 GB a month", body: "The data your apps send, as it arrives, still compressed. Reading, searching, alerts, and MCP calls never count." },
  { title: "At the limit", body: "The cloud stops taking new data until the 1st and answers 429. Your apps keep running, and what you sent stays readable." },
  { title: "Where new teams start", body: "Free is the plan every new organization starts on. A paid plan you cancel goes back to it and keeps 14 days of history." },
];

export const OPEN: { title: string; body: string }[] = [
  { title: "The add-ons", body: "For .NET, Node, React, Vue, Angular, Svelte, and the browser, on NuGet and npm. Java, Python, and Go use OpenTelemetry." },
  { title: "The hub", body: "One command, one SQLite file, and the same dashboard pages as the in-app one." },
  { title: "Your own cloud", body: "Run the cloud on your own Postgres, with ClickHouse when you grow. Billing is off unless it starts with Stripe keys, so there are no plans, caps, or prompts." },
];
