import { LINKS } from "@/lib/links";
import { FeatureClose, FeatureHero, Head } from "@/sections/feature/Parts";
import { START_URL } from "@/sections/pricing/plans";
import { OPEN, PLAN, REQUESTS_SHOT, ROWS, WAYS } from "./data";

function Cols({ items, n }: { items: { title: string; body: string }[]; n: 3 | 4 }) {
  return (
    <div className={`wl-ft-cols wl-ft-cols-${n}`}>
      {items.map((c) => <div key={c.title}><h3>{c.title}</h3><p>{c.body}</p></div>)}
    </div>
  );
}

function Ways() {
  return (
    <section className="wl-section wl-paper">
      <div className="wl-wrap">
        <Head title="Three ways to run it. All free.">Pick where your traces live. Moving from one to the next takes an environment variable and no code change.</Head>
        <div className="wl-ft-table-wrap">
          <table className="wl-ft-table wl-fr-table">
            <thead><tr><th scope="col"><span className="wl-sr-only">What</span></th>{WAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
            <tbody>
              {ROWS.map((r) => <tr key={r.label}><th scope="row">{r.label}</th>{r.cells.map((c, i) => <td key={i}>{c}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
        <p className="wl-ft-after">Teams that need more than 10 GB or longer history can <a href="/pricing/">pay for data</a>, never for people.</p>
      </div>
    </section>
  );
}

export function Free() {
  return (
    <main>
      <FeatureHero
        lines={["Free, and it", "stays free."]}
        lede="The add-ons, the dashboard, and the hub are open source under MIT. Run them on your own machine with no account. When your team wants one shared place, WizeLens Cloud has a free plan too."
        primary={{ label: "Install it free", href: LINKS.start }}
        secondary={{ label: "Start a free cloud", href: START_URL }}
        shot={REQUESTS_SHOT}
      />
      <Ways />
      <section className="wl-section">
        <div className="wl-wrap">
          <Head title="The free plan, in plain words.">WizeLens Cloud Free is for one app, or for trying it out. These are its rules, with nothing in small print.</Head>
          <Cols items={PLAN} n={4} />
        </div>
      </section>
      <section className="wl-section wl-paper">
        <div className="wl-wrap">
          <Head title="Open source you can run yourself.">Every part is MIT licensed. Read the code, run it, and change it.</Head>
          <Cols items={OPEN} n={3} />
          <p className="wl-ft-after">The code is on <a href={LINKS.repo}>GitHub</a>, and the <a href={LINKS.license}>MIT license</a> is one page.</p>
        </div>
      </section>
      <FeatureClose
        title="Start free in five minutes."
        lede="Add the package and open /_wizelens. Move to the hub or the cloud when you need more."
        primary={{ label: "Read the quick start", href: LINKS.start }}
        secondary={{ label: "See pricing", href: "/pricing/" }}
      />
    </main>
  );
}
