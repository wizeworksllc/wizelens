import type { CSSProperties, ReactNode } from "react";
import { Headline, riseDelay } from "@/components/ui/Headline";
import { ArrowRight } from "@/components/ui/icons";
import { LINKS } from "@/lib/links";
import { CAPTURE, HERO_SHOT, HUD_SHOT, INSIGHTS_SHOT, JOIN_STEPS, MAP_SHOT, STEPS, TIMELINE_SHOT } from "./data";
import { Shot } from "./Shot";

// Puts the {code} mark in a sentence back as inline code.
function withCode(body: string, code?: string): ReactNode {
  if (!code) return body;
  const [before, after] = body.split("{code}");
  return <>{before}<code>{code}</code>{after}</>;
}

function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="wl-head wl-head-split">
      <h2 className="wl-h2 wl-tr-h2">{title}</h2>
      <p className="wl-lede">{children}</p>
    </div>
  );
}

function Hero() {
  return (
    <section className="wl-tr-hero">
      <div className="wl-wrap">
        <div className="wl-tr-hero-head">
          <Headline lines={["Stop guessing", "why it’s slow."]} />
          <div className="wl-tr-hero-sub wl-rise" style={riseDelay(0.35)}>
            <p className="wl-lede">WizeLens records everything one click does, from the browser through every service to every SQL query, and puts it on one timeline. Then it points at the problem. Two lines of code, free and open source.</p>
            <div className="wl-hero-cta">
              <a href={LINKS.start} className="wl-btn wl-btn-primary">Start free <ArrowRight /></a>
              <a href="/#install" className="wl-btn wl-btn-ghost">See the 5-minute install</a>
            </div>
          </div>
        </div>
        <div className="wl-rise" style={riseDelay(0.5)}><Shot shot={HERO_SHOT} eager /></div>
      </div>
    </section>
  );
}

function Walk() {
  const bands = STEPS.map((s) => <span key={s.id} className="wl-tr-band" data-step={s.id} style={{ top: `${s.top}%`, height: `${s.height}%` } as CSSProperties} />);
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="Read one request from top to bottom.">Every step the request took, in order, with its time. The slow part is the long bar. Open any row to see the SQL with its parameters, the headers, or the answer.</Head>
        <div className="wl-tr-walk">
          <div>
            <ol className="wl-tr-steps">
              {STEPS.map((s) => (
                <li key={s.id} tabIndex={0} data-step={s.id}>
                  <span className={`wl-tr-key wl-tr-key-${s.kind}`} />
                  <div><h3>{s.title}</h3><p>{withCode(s.body, s.code)}</p><span className="wl-tr-time">{s.time}</span></div>
                </li>
              ))}
            </ol>
            <p className="wl-tr-hint">Point at a step, or tap it, to find it on the timeline.</p>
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
        <div className="wl-tr-join">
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
        <div className="wl-tr-table-wrap">
          <table className="wl-tr-table">
            <thead><tr><th scope="col">Part</th><th scope="col">.NET</th><th scope="col">Node</th></tr></thead>
            <tbody>
              {CAPTURE.map((c) => (
                <tr key={c.part}><th scope="row">{c.part}</th>{c.node ? <><td>{c.dotnet}</td><td>{c.node}</td></> : <td colSpan={2}>{c.dotnet}</td>}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="wl-tr-after">Java, Python, and Go use the OpenTelemetry agents with WizeLens defaults. <a href="/java/">Java</a>, <a href="/python/">Python</a>, <a href="/go/">Go</a>.</p>
      </div>
    </section>
  );
}

function Close() {
  return (
    <section className="wl-section wl-night">
      <div className="wl-wrap wl-head wl-head-split wl-tr-close">
        <h2 className="wl-h2 wl-tr-h2">See your own app this way in five minutes.</h2>
        <div>
          <p className="wl-lede">Two lines in .NET. One middleware in Node. One provider in React. It runs on your machine and keeps its traces there. Free and open source under MIT.</p>
          <div className="wl-hero-cta">
            <a href={LINKS.start} className="wl-btn wl-btn-primary">Start free <ArrowRight /></a>
            <a href={LINKS.docs} className="wl-btn wl-btn-ghost">Read the docs</a>
          </div>
        </div>
      </div>
    </section>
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
