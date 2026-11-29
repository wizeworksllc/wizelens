// The words, code, and screenshot of /install. The code and facts come from content/docs/quick-start.md and the stack pages.
import type { Shot } from "@/sections/feature/types";

export const DASHBOARD_SHOT: Shot = {
  src: "/shots/install/dashboard.webp", width: 2880, height: 2000,
  bar: "localhost:5001/_wizelens",
  alt: "The WizeLens dashboard inside RocketEase on a laptop: Overview with 135 requests, 696 SQL queries, 37 insights, request activity, a timing breakdown, services, and recent requests. The top bar says In-app, rocketease-platform, kept 24 h.",
  source: ["RocketEase · on a laptop", "the dashboard inside the app"],
  caption: "This dashboard runs inside RocketEase itself, at /_wizelens. We did not sign in or start anything else to see it. Inside an app, WizeLens keeps the last 24 hours or 2,000 traces.",
  focus: { x: 0.575, y: 0.033, scale: 2, ring: [48.6, 1.4, 17.7, 3.8], tag: "Inside the app, kept 24 hours" },
};

export type Step = { title: string; body: string; code?: string; file: string; snippet: string };

export const STEPS: Step[] = [
  {
    title: "Add it to your API",
    body: "One package and two lines in ASP.NET Core on .NET 8, 9, or 10. In Node, one middleware goes first and one error handler goes last.",
    file: "Program.cs",
    snippet: `// dotnet add package WizeLens.AspNetCore --prerelease
using WizeLens;

builder.Services.AddWizeLens();
var app = builder.Build();
app.UseWizeLens();`,
  },
  {
    title: "Add your database",
    body: "One line per driver or ORM, and every query is traced with its parameters. EF Core, Dapper, pg, Prisma, and the rest are on the stack pages.",
    file: "server.ts",
    snippet: `import pg from "pg";
import { createWizeLens, instrumentPg } from "@wizeworks/lens-node";

const wizelens = createWizeLens({ serviceName: "orders-api" });
instrumentPg(wizelens, pg);`,
  },
  {
    title: "Add the browser",
    body: "Pages your .NET or Node app renders need nothing here. In development the add-on puts the browser script and the HUD on them by itself. A React app adds one import and one provider.",
    file: "main.tsx",
    snippet: `import "@wizeworks/lens-react/install";
import { WizeLensProvider } from "@wizeworks/lens-react";

<WizeLensProvider endpoint="/_wizelens" enabled={import.meta.env.DEV}>
  <App />
</WizeLensProvider>`,
  },
  {
    title: "Open the dashboard",
    body: "Run your app and browse to {code} on any service. Each server trace now starts at the click that caused it.",
    code: "/_wizelens",
    file: "browser",
    snippet: "http://localhost:5000/_wizelens",
  },
];

export const AUTO_CODE = `# Node
NODE_OPTIONS="--import @wizeworks/lens-node/auto" node server.js

# .NET 10
DOTNET_STARTUP_HOOKS=/opt/wizelens/dotnet/WizeLens.AutoInstrumentation.dll dotnet MyApp.dll

# Kubernetes: label the pod
wizelens.dev/inject: node`;

export const AUTO: { title: string; body: string; code?: string }[] = [
  { title: "Node", body: "One environment variable imports WizeLens before your app starts. No change to the code." },
  { title: ".NET", body: "On .NET 10, the startup hook does what AddWizeLens and UseWizeLens do, with no change to the app." },
  { title: "Kubernetes", body: "Label the pod, and a webhook sets the variable for you. Platform teams can turn it on for every service." },
];

export const SAFE: { title: string; body: string; code?: string }[] = [
  { title: "In development", body: "The .NET and Node add-ons are on. You get the dashboard at {code} and the HUD on the pages it serves.", code: "/_wizelens" },
  { title: "In production", body: "They do nothing until you turn them on. Then they only send, to the hub or the cloud, and serve no dashboard, so nobody can read traces from the app itself." },
  { title: "Browser, Java, Python, Go", body: "They are on wherever they run, and they only send. {code} turns off Java, Python, and Go, and enabled: false turns off the browser.", code: "WIZELENS_ENABLED=false" },
];
