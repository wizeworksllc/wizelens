import { CopyCommand } from "@/components/ui/CopyCommand";
import { LINKS } from "@/lib/links";
import { CodeCard } from "@/sections/feature/CodeCard";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Install } from "@/sections/install/Install";
import { AUTO, AUTO_CODE, DASHBOARD_SHOT, SAFE, STEPS } from "./data";

const QUICK = { label: "Read the quick start", href: LINKS.start };

function Cols({ items }: { items: { title: string; body: string; code?: string }[] }) {
  return (
    <div className="wl-ft-cols wl-ft-cols-3">
      {items.map((c) => <div key={c.title}><h3>{c.title}</h3><p>{withCode(c.body, c.code)}</p></div>)}
    </div>
  );
}

function Steps() {
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="From nothing to a trace.">The quick start, for ASP.NET Core, Node, and React. Each part is a package and a line or two. Java, Python, and Go send through OpenTelemetry instead.</Head>
        <ol className="wl-in-steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <div><h3 className="wl-h3">{s.title}</h3><p>{withCode(s.body, s.code)}</p></div>
              <CodeCard file={s.file} code={s.snippet} />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function NoCode() {
  return (
    <section className="wl-section">
      <div className="wl-wrap">
        <Head title="Or change no code at all.">For a platform team, or an app you cannot edit. A variable, a startup hook, or a pod label turns WizeLens on.</Head>
        <CodeCard file="terminal" code={AUTO_CODE} />
        <Cols items={AUTO} />
      </div>
    </section>
  );
}

function Safe() {
  return (
    <section className="wl-section">
      <div className="wl-wrap">
        <Head title="Safe to leave in.">You can commit it today. It helps you while you build, and stays quiet in production until you ask for it.</Head>
        <Cols items={SAFE} />
        <p className="wl-ft-after">The <a href="/docs/production/">Production page</a> shows how to turn it on and what it sends.</p>
      </div>
    </section>
  );
}

function Hub() {
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap wl-head wl-head-split wl-in-hub">
        <h2 className="wl-h2 wl-ft-h2">More than one service?</h2>
        <div>
          <p className="wl-lede">Install WizeLens in each one, and they find each other through the trace headers. To see every service in one place, start the local hub. It keeps 7 days in one SQLite file, and any language can send OpenTelemetry to it.</p>
          <CopyCommand command="npx @wizeworks/lens-hub" />
          <p className="wl-ft-after">Then point each service at it with <code>WIZELENS_HUB</code>. <a href="/tracing/">See how the services join up</a>.</p>
        </div>
      </div>
    </section>
  );
}

export function InstallPage() {
  return (
    <main>
      <FeatureHero
        lines={["Your first trace", "in five minutes."]}
        lede="Add a package and two lines, run your app, and open /_wizelens on it. No account, no collector, and no agent to run. It is on while you build and quiet in production."
        primary={QUICK}
        secondary={{ label: "See every platform", href: "#install" }}
        shot={DASHBOARD_SHOT}
      />
      <Steps />
      <NoCode />
      <Install />
      <Safe />
      <Hub />
      <FeatureClose
        title="Your first trace is five minutes away."
        lede="Free and open source under MIT. No account, no card, and nothing to run beside your app."
        primary={QUICK}
        secondary={{ label: "Why it is free", href: "/free/" }}
      />
    </main>
  );
}
