import type { CSSProperties } from "react";
import { LINKS } from "@/lib/links";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { CAPTURE, HERO_SHOT, HUD_SHOT, INSIGHTS_SHOT, JOIN_STEPS, MAP_SHOT, STEPS, TIMELINE_SHOT } from "./data";

const START = { label: "Start free", href: LINKS.start };

function Hero() {
  return (
    <FeatureHero
      lines={["Stop guessing", "why it’s slow."]}
      lede="WizeLens records everything one click does, from the browser through every service to every SQL query, and puts it on one timeline. Then it points at the problem. Two lines of code, free and open source."
      primary={START}
      secondary={{ label: "See the 5-minute install", href: "/install/" }}
      shot={HERO_SHOT}
    />
  );
}

function Walk() {
  const bands = STEPS.map((s) => <span key={s.id} className="wl-ft-band" data-step={s.id} style={{ top: `${s.top}%`, height: `${s.height}%` } as CSSProperties} />);
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="Read one request from top to bottom.">Every step the request took, in order, with its time. The slow part is the long bar. Open any row to see the SQL with its parameters, the headers, or the answer.</Head>
        <div className="wl-ft-walk">
          <div>
            <ol className="wl-ft-steps">
              {STEPS.map((s) => (
                <li key={s.id} tabIndex={0} data-step={s.id}>
                  <span className={`wl-ft-key wl-ft-key-${s.kind}`} />
                  <div><h3>{s.title}</h3><p>{withCode(s.body, s.code)}</p><span className="wl-ft-time">{s.time}</span></div>
                </li>
              ))}
            </ol>
            <p className="wl-ft-hint">Point at a step, or tap it, to find it on the timeline.</p>
          </div>
          <Shot shot={TIMELINE_SHOT} overlay={bands} wide />
        </div>
      </div>
    </section>
  );
}

function ServiceMap() {
  return (
    <section className="wl-section">
      <div className="wl-wrap">
        <Head title="Add a service. It shows up on the map.">Install WizeLens in each service and they find each other through the trace headers. There is no collector to run and nothing to wire up between them. We never drew this map of RocketEase. WizeLens made it from real traffic.</Head>
        <Shot shot={MAP_SHOT} />
        <div className="wl-ft-cols">
          {JOIN_STEPS.map((j) => <div key={j.title}><h3>{j.title}</h3><p>{withCode(j.body, j.code)}</p></div>)}
        </div>
      </div>
    </section>
  );
}

function Capture() {
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="Works with what you already run.">One line per framework or database driver. Or no code change at all, with a startup hook. The same timeline in every language.</Head>
        <div className="wl-ft-table-wrap">
          <table className="wl-ft-table">
            <thead><tr><th scope="col">Part</th><th scope="col">.NET</th><th scope="col">Node</th></tr></thead>
            <tbody>
              {CAPTURE.map((c) => (
                <tr key={c.part}><th scope="row">{c.part}</th>{c.node ? <><td>{c.dotnet}</td><td>{c.node}</td></> : <td colSpan={2}>{c.dotnet}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="wl-ft-after">Java, Python, and Go use the OpenTelemetry agents with WizeLens defaults. <a href="/java/">Java</a>, <a href="/python/">Python</a>, <a href="/go/">Go</a>.</p>
      </div>
    </section>
  );
}

function Close() {
  return (
    <FeatureClose
      title="See your own app this way in five minutes."
      lede="Two lines in .NET. One middleware in Node. One provider in React. It runs on your machine and keeps its traces there. Free and open source under MIT."
      primary={START}
      secondary={{ label: "Read the docs", href: LINKS.docs }}
    />
  );
}

export function Tracing() {
  return (
    <main>
      <Hero />
      <Walk />
      <ServiceMap />
      <section className="wl-section wl-paper">
        <div className="wl-wrap">
          <Head title="It finds the problems you didn’t know to look for.">N+1 queries, repeated queries, slow queries, chatty pages, and slow renders. WizeLens checks every trace for them, ranks them by impact, and writes down how to fix each one.</Head>
          <Shot shot={INSIGHTS_SHOT} />
        </div>
      </section>
      <section className="wl-section">
        <div className="wl-wrap">
          <Head title="Catch it before you commit.">While you build, a small card in the corner of your app shows what each page cost: total, server, database, and render time. When something is off, the card changes color. Open it to see the query that caused it.</Head>
          <Shot shot={HUD_SHOT} />
        </div>
      </section>
      <Capture />
      <Close />
    </main>
  );
}
