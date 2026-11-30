import type { ReactNode } from "react";
import { LINKS } from "@/lib/links";
import { FeatureClose, FeatureHero, Head, withCode } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { ERRORS, ERRORS_SHOT, HOSTS_SHOT, LOGS, LOGS_SHOT, METRICS, SERVICES_SHOT, UPTIME, UPTIME_SHOT } from "./data";

const START = { label: "Start free", href: LINKS.start };

function Cols({ items }: { items: { title: string; body: string; code?: string }[] }) {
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

export function ObservabilityPage() {
  return (
    <main>
      <FeatureHero
        lines={["Your users' browsers", "write logs too."]}
        lede="WizeLens keeps errors, logs, metrics, hosts, and uptime next to the traces they came from, and that includes the console in your users' browsers. Click a line's request to open its trace. Logs, errors, and runtime metrics come from the package that already sends your traces."
        primary={START}
        secondary={{ label: "See the 5-minute install", href: "/install/" }}
        shot={LOGS_SHOT}
      />
      <Band paper title="Logs, in requests and out of them." lede="Every line your loggers write, from every service and every browser. A line written in a request opens its trace. A line written anywhere else says so.">
        <Cols items={LOGS} />
      </Band>
      <Band title="Errors you can close." lede="Every exception, grouped by cause, with its stack, its request, and the users it hit. Resolve one, ignore one, or give one to a teammate, like an error tracker.">
        <Shot shot={ERRORS_SHOT} />
        <Cols items={ERRORS} />
      </Band>
      <Band paper title="When the site stops answering, you know why." lede="Uptime checks run from the cloud or from the hub on your own machine. A check is just another service, so its runs sit next to your own requests.">
        <Shot shot={UPTIME_SHOT} />
        <Cols items={UPTIME} />
      </Band>
      <Band title="Every service, and everything it calls." lede="WizeLens builds the list from the traces. Nothing to register and nothing to keep up to date. The same page draws a map of who calls whom, and each row opens the service's own page with its versions.">
        <Shot shot={SERVICES_SHOT} />
      </Band>
      <Band paper title="Hosts and Kubernetes, from the standard collector." lede="WizeLens has no agent of its own. The OpenTelemetry Collector reads your hosts and your cluster, and one Helm chart sets it up. Nodes, pods, workloads, restarts, and out-of-memory kills show next to the services that run on them.">
        <Shot shot={HOSTS_SHOT} />
      </Band>
      <Band title="Runtime metrics with no code." lede="CPU, memory, garbage collection, and request times for every service, sampled while it runs. Your own counters chart the same way.">
        <Cols items={METRICS} />
      </Band>
      <FeatureClose
        title="See your whole stack in one place."
        lede="Install the package, run your app, and open /_wizelens. Logs, errors, and metrics are on from the first request. Free and open source under MIT."
        primary={START}
        secondary={{ label: "Read the docs", href: LINKS.docs }}
      />
    </main>
  );
}
