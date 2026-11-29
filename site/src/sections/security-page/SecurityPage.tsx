import type { ReactNode } from "react";
import { LINKS } from "@/lib/links";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { BEFORE_SHOT, FIXED_SHOT, FIXES, HIDDEN, LOOP, RULES, type Fix } from "./data";

const START = { label: "Start free", href: LINKS.start };

function Cols({ items }: { items: Fix[] }) {
  return (
    <div className="wl-ft-cols wl-ft-cols-4">
      {items.map((c) => <div key={c.title}><h3>{c.title}</h3><p>{withCode(c.body, c.code)}</p></div>)}
    </div>
  );
}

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

function Rules() {
  return (
    <div className="wl-ft-table-wrap wl-ft-stack">
      <table className="wl-ft-table">
        <thead><tr><th scope="col">OWASP</th><th scope="col">Risk</th><th scope="col">What WizeLens sees</th></tr></thead>
        <tbody>
          {RULES.map((r) => (
            <tr key={r.risk}><td data-label="OWASP"><code>{r.owasp}</code></td><th scope="row">{r.risk}</th><td data-label="What WizeLens sees">{r.sees}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SecurityScanningPage() {
  return (
    <main>
      <FeatureHero
        lines={["Find what", "your tests miss."]}
        lede="WizeLens reads every request, query, header, and log line your app really serves, and maps what it finds to the OWASP Top 10. It checks every package your services run against OSV too. There is nothing to scan and nothing to schedule."
        primary={START}
        secondary={{ label: "Read the security docs", href: "/docs/security/" }}
        shot={FIXED_SHOT}
      />
      <Band paper title="One day, from open to fixed." lede="We run WizeLens on our own apps. The morning it checked RocketEase, it found a leaked token, a secret in hundreds of URLs, missing headers, and 15 packages with published advisories. By that night, all of it was fixed.">
        <Shot shot={BEFORE_SHOT} />
        <Cols items={FIXES} />
      </Band>
      <Band title="Rules that read real traffic." lede="Each rule reads what your app really did. A06 and A08 need a design review, so WizeLens does not guess at them.">
        <Rules />
      </Band>
      <Band paper title="Secrets stay hidden." lede="WizeLens finds a secret without keeping it. Values are replaced before anything is stored, and a risk names what was found and where, never the value.">
        <Cols items={HIDDEN} />
      </Band>
      <Band title="Close the loop." lede="A risk is a strong hint from real traffic. Open its example trace, fix it, and mark it. WizeLens keeps watching.">
        <Cols items={LOOP} />
      </Band>
      <FeatureClose
        title="See what your traffic says."
        lede="Install the package, run your app, and open the Security page. The rules run on the hub, in the cloud, and in your app, and they give the same answer everywhere. Free and open source under MIT."
        primary={START}
        secondary={{ label: "See the 5-minute install", href: "/install/" }}
      />
    </main>
  );
}
