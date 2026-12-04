// The words of /ai, from content/docs/ai-access.md.
type Item = { title: string; body: string; code?: string };
type Step = Item & { file: string; snippet: string };

export const CONNECT: Step[] = [
  { title: "Claude", body: "WizeLens is in Claude's connector directory. Open it there and click Connect, or add a custom connector with this address. Claude opens WizeLens. Sign in, pick the organization and the projects, and click Allow.", file: "Connector address", snippet: "https://mcp.wizelens.com" },
  { title: "Claude Code, Cursor, and VS Code", body: "Add the address as a remote HTTP server. The client opens the WizeLens sign-in, with OAuth 2.1 and PKCE as the MCP spec asks. In Claude Code, run {code} and choose wizelens.", code: "/mcp", file: "terminal", snippet: "claude mcp add --transport http wizelens https://mcp.wizelens.com" },
  { title: "Scripts and CI", body: "No person to sign in? Make a read key under Connect, AI read keys, and send it as a header. A key for one project reads only that project.", file: ".mcp.json", snippet: '{\n  "mcpServers": {\n    "wizelens": {\n      "type": "http",\n      "url": "https://mcp.wizelens.com",\n      "headers": { "Authorization": "Bearer wl_rk_..." }\n    }\n  }\n}' },
  { title: "On your own machine", body: "Turn MCP on per service, or start the hub with {code} to cover every service at one address. It is off until you turn it on.", code: "--mcp", file: "Program.cs", snippet: "builder.Services.AddWizeLens(o => o.EnableMcp = true);\n\n// http://localhost:5100/_wizelens/mcp" },
];

export const TOOLS: { tool: string; ask: string }[] = [
  { tool: "get_overview", ask: "How is everything doing? Every service's status, traffic, errors, and p95, the top errors, and the biggest insights." },
  { tool: "list_problems", ask: "Is anything wrong right now, and why? Problems with a suspected cause." },
  { tool: "get_timeseries", ask: "How did traffic, errors, and latency change? Exact numbers per bucket." },
  { tool: "group_requests", ask: "Which endpoints are busiest, failing most, or slowest?" },
  { tool: "get_page", ask: "Any of 21 dashboard pages, with the numbers the dashboard shows." },
  { tool: "list_traces", ask: "What happened recently? Anything slow or failing?" },
  { tool: "get_trace", ask: "Everything in one request, across services, redacted." },
  { tool: "get_errors", ask: "What broke, and where? With stack traces." },
  { tool: "find_slow_queries", ask: "Which queries are slow? With their SQL." },
  { tool: "find_n_plus_one", ask: "Where are the N+1 queries and N+1 calls? The most time first." },
  { tool: "find_security_issues", ask: "What security risks does real traffic show? OWASP Top 10, with an example trace." },
  { tool: "search", ask: "Requests, traces, spans, or logs that match a search." },
  { tool: "search_fields", ask: "What can I search on?" },
  { tool: "list_tags", ask: "Which tags does this project have?" },
  { tool: "list_metrics", ask: "Which metrics are there, with the newest value of each?" },
  { tool: "get_metric", ask: "How is CPU, memory, or my own counter doing?" },
  { tool: "get_alerts", ask: "Which alerts are firing? Channel secrets are left out." },
  { tool: "list_projects", ask: "Which projects can I read?" },
];

export const GUARDS: Item[] = [
  { title: "Read-only", body: "The only permission is {code}. No tool can change anything.", code: "wizelens:read" },
  { title: "Only what you picked", body: "One organization, and the projects you tick. All projects also covers the ones made later." },
  { title: "Redacted", body: "Authorization headers, cookies, passwords, tokens, and secrets are replaced before they are stored, so an agent never sees them." },
  { title: "Until you end it", body: "Access lasts an hour and renews on its own. Remove an app under My apps. Admins can remove anyone's." },
];

export const MORNING = "Every weekday at 8:00, call get_overview for the last 24 hours.\nTell me which services need attention, which errors are new\nor growing, and which endpoints got slower. Keep it short.";
