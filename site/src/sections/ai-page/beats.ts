// A real session: Claude asking WizeLens Cloud about RocketEase production, Nov 2026. Results trimmed, never edited.
import type { Beat } from "@/sections/ai/script";

export const SESSION: Beat[] = [
  { kind: "ask", text: "What should I fix first in RocketEase this week?" },
  { kind: "call", tool: "get_overview", args: '{ "project": "ae36e249…", "range": "7d" }' },
  {
    kind: "result",
    lines: [
      '"avgDurationMs": { "value": 33.65, "previous": 15.05, … },',
      '"needsAttention": [',
      '  "rocketease-worker: degraded",',
      '  "graph.facebook.com: degraded", …',
    ],
  },
  { kind: "call", tool: "find_n_plus_one", args: '{ "project": "ae36e249…", "range": "7d", "limit": 5 }' },
  {
    kind: "result",
    lines: [
      '"shape": "GET api.linkedin.com/rest/organizations/{}",',
      '"requests": 5, "repeats": 40, "totalMs": 8026, …',
      '"shape": "update \\"workspace_membership\\" set \\"last_opened_at\\" = $? …",',
      '"requests": 13, "repeats": 75, "totalMs": 358, …',
    ],
  },
  { kind: "call", tool: "get_trace", args: '{ "project": "ae36e249…", "traceId": "de39056a…" }' },
  {
    kind: "result",
    lines: [
      '"wizelens.browser.route": "/app/{}/create",',
      '"dbCount": 43,',
      '"name": "UPDATE workspace_membership",',
      '"http.request.header.cookie": "[redacted]",',
    ],
  },
  {
    kind: "answer",
    text: "Two loops. Connecting a LinkedIn page asks LinkedIn about each organization in turn, 40 calls and 8 s across 5 requests. And one save on Create writes workspace_membership.last_opened_at 6 times. Ask LinkedIn for every organization at once, and set last_opened_at once per request.",
  },
  {
    kind: "audit",
    text: "Audit log: get_overview · with Claude · project RocketEase\nAudit log: find_n_plus_one · with Claude · project RocketEase\nAudit log: get_trace · with Claude · project RocketEase",
  },
];
