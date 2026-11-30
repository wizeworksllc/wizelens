import { LINKS } from "@/lib/links";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { CAUSES, FIX, LIST_SHOT, PROBLEMS_SHOT, RULES, TRACE_SHOT, TRACK, WHERE } from "./data";

const START = { label: "Start free", href: LINKS.start };

function Cols({ items, n }: { items: { title: string; body: string; code?: string }[]; n: 3 | 4 }) {
  return (
    <div className={`wl-ft-cols wl-ft-cols-${n}`}>
      {items.map((c) => <div key={c.title}><h3>{c.title}</h3><p>{withCode(c.body, c.code)}</p></div>)}
    </div>
  );
}

function Case() {
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="This is the loop it found.">The open insight, as one real request. Code like this passes review and every test, then costs more than a second on a real account.</Head>
        <Shot shot={TRACE_SHOT} />
        <Cols items={FIX} n={3} />
      </div>
    </section>
  );
}

function Rules() {
  return (
    <section className="wl-section">
      <div className="wl-wrap">
        <Head title="What it looks for.">Plain rules with plain numbers. The same ones run in .NET, in Node, and on the hub and the cloud for Java, Python, and Go, so every service gives the same answer.</Head>
        <div className="wl-ft-table-wrap wl-ft-stack">
          <table className="wl-ft-table">
            <thead><tr><th scope="col">Insight</th><th scope="col">When WizeLens flags it</th><th scope="col">The usual fix</th></tr></thead>
            <tbody>
              {RULES.map((r) => <tr key={r.name}><th scope="row">{r.name}</th><td data-label="When WizeLens flags it">{r.when}</td><td data-label="The usual fix">{r.fix}</td></tr>)}
            </tbody>
          </table>
        </div>
        <p className="wl-ft-after">SET, BEGIN, COMMIT, and the other session statements never count. Change the 5 and the 100 for each project, or in code. The <a href="/docs/insights/">Insights docs</a> have every setting.</p>
      </div>
    </section>
  );
}

function Problems() {
  return (
    <section className="wl-section">
      <div className="wl-wrap">
        <Head title="When a whole service is off, it says why.">There is no threshold to set. WizeLens compares each hour with the same hour of the same weekday in the 4 weeks before. Services that go wrong together and call each other become one problem with one suspected cause. Plain statistics, with no AI inside.</Head>
        <Shot shot={PROBLEMS_SHOT} />
        <Cols items={CAUSES} n={4} />
      </div>
    </section>
  );
}

export function InsightsPage() {
  return (
    <main>
      <FeatureHero
        lines={["Eight calls.", "One would do."]}
        lede="WizeLens reads every request for the mistakes that slow real apps down. Queries and calls in a loop, the same query twice, slow queries, and pile-ups at the database. It ranks what it finds by the time it costs and says how to fix it. There is nothing to set up."
        primary={START}
        secondary={{ label: "See the 5-minute install", href: "/install/" }}
        shot={LIST_SHOT}
      />
      <Case />
      <Rules />
      <section className="wl-section wl-paper">
        <div className="wl-wrap">
          <Head title="Fixed means fixed.">On the hub and the cloud, an insight works like an error group. It stays closed until your code brings it back.</Head>
          <Cols items={TRACK} n={4} />
        </div>
      </section>
      <Problems />
      <section className="wl-section wl-paper">
        <div className="wl-wrap">
          <Head title="It shows up where you already look.">The same insights, from your browser while you build to your agent while you debug.</Head>
          <Cols items={WHERE} n={4} />
        </div>
      </section>
      <FeatureClose
        title="Find the N+1 in your own app."
        lede="Install the package, run your app, and open /_wizelens. Insights are on from the first request. Free and open source under MIT."
        primary={START}
        secondary={{ label: "Read the Insights docs", href: "/docs/insights/" }}
      />
    </main>
  );
}
