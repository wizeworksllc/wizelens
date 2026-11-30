// Screenshots of /ai: the audit log of the hero's session, and the connected apps. Cloud production, Nov 2026.
import type { Shot } from "@/sections/feature/types";

export const AUDIT_SHOT: Shot = {
  src: "/shots/ai/audit.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/people/audit",
  alt: "The WizeLens audit log, People and access. The newest rows read AI agent read data, get_trace, find_n_plus_one, and get_overview, each with Claude, project RocketEase, made by one person whose name is blurred.",
  source: ["WizeWorks · cloud", "the session above"],
  caption: "The three calls from the session above, newest first. Each row names the person, the app, the tool, and the project. Export the log as CSV or JSON.",
  focus: { x: 0.66, y: 0.5, scale: 1.35, ring: [34.8, 41.4, 63.1, 17.3], tag: "Three calls, three rows" },
};

export const APPS_SHOT: Shot = {
  src: "/shots/ai/apps.webp", width: 2880, height: 920,
  bar: "app.wizelens.com/_wizelens/#/people/apps",
  alt: "Connected apps in WizeLens: Harness and Claude, each connected by one person, each able to read all projects, with when it was connected, when it was last used, and a Disconnect button.",
  source: ["WizeWorks · cloud", "connected apps"],
  caption: "Every app anyone in the organization connected, what it can read, and when it last read it. Disconnect ends it at once.",
};
