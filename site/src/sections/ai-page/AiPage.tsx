import type { ReactNode } from "react";
import { LINKS } from "@/lib/links";
import { CodeCard } from "@/sections/feature/CodeCard";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { Clients } from "./Clients";
import { CONNECT, GUARDS, MORNING, TOOLS } from "./data";
import { Session } from "./Session";
import { APPS_SHOT, AUDIT_SHOT } from "./shots";

const START = { label: "Start free", href: LINKS.start };

function Band({ paper, title, lede, children }: { paper?: boolean; title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <section className={`wl-section${paper ? " wl-paper" : ""}`}>
      <div className="wl-wrap">
        <Head title={title}>{lede}</Head>
        {children}
      </div>
    </section>
  );
}

function Connect() {
  return (
    <ol className="wl-in-steps">
      {CONNECT.map((s) => (
        <li key={s.title}>
          <div><h3 className="wl-h3">{s.title}</h3><p>{withCode(s.body, s.code)}</p></div>
          <CodeCard file={s.file} code={s.snippet} />
        </li>
      ))}
    </ol>
  );
}

function Tools() {
  return (
    <div className="wl-ft-table-wrap wl-ft-stack">
      <table className="wl-ft-table">
        <thead><tr><th scope="col">Tool</th><th scope="col">What it answers</th></tr></thead>
        <tbody>
          {TOOLS.map((t) => <tr key={t.tool}><th scope="row"><code>{t.tool}</code></th><td data-label="What it answers">{t.ask}</td></tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function AiPage() {
  return (
    <main>
      <FeatureHero
        lines={["Ask your agent", "what broke."]}
        lede="WizeLens has no AI of its own. It lets Claude, ChatGPT, Copilot, Cursor, Gemini, and any MCP client read your traces, errors, logs, and metrics, read-only, for the projects you pick. Every call lands in your audit log with the person and the app that made it."
        primary={START}
        secondary={{ label: "Read the AI access docs", href: "/docs/ai-access/" }}
      >
        <Session />
      </FeatureHero>
      <Band title="Add it to your AI tool." lede="One click where your tool has an install link, one line where it does not. Claude, ChatGPT, Copilot, Cursor, Gemini, Kiro, Goose, and any MCP client.">
        <Clients />
      </Band>
      <Band paper title="Every call is on the record." lede="The audit log keeps each call with the person, the app, the project, and the tool. Admins see every connected app in the organization and can end any of them.">
        <Shot shot={AUDIT_SHOT} />
        <Shot shot={APPS_SHOT} />
      </Band>
      <Band title="Connect in a minute." lede="One address for the cloud, mcp.wizelens.com. Your agent signs in as you and sees what you see, minus anything you leave out.">
        <Connect />
      </Band>
      <Band paper title="What it can read." lede="18 tools, each a question you would ask the dashboard. Most of them also run on the hub and inside your app, so a local agent gets the same answers.">
        <Tools />
      </Band>
      <Band title="What it can never do." lede="An agent gets a window. It cannot change a setting, delete data, or read a project you did not pick.">
        <div className="wl-ft-cols wl-ft-cols-4">
          {GUARDS.map((g) => <div key={g.title}><h3>{g.title}</h3><p>{withCode(g.body, g.code)}</p></div>)}
        </div>
      </Band>
      <Band paper title="A report before your coffee." lede="A connection keeps working without you, so a scheduled agent can read WizeLens every morning. One call covers every project it may see.">
        <CodeCard file="Scheduled task" code={MORNING} />
      </Band>
      <FeatureClose
        title="Let your agent look."
        lede="Add mcp.wizelens.com to Claude, ChatGPT, Copilot, Cursor, Gemini, or any MCP client. MCP is on every plan, the free one too."
        primary={START}
        secondary={{ label: "Read the AI access docs", href: "/docs/ai-access/" }}
      />
    </main>
  );
}
