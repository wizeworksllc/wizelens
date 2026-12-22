import { fmtMetric, type MetricInfo, type MetricsModel } from "@wizeworks/lens-core/internal";
import { useServiceScope } from "../../data/prefs";
import { setQuery } from "../../routes";
import { Select } from "../../ui/Controls";
import { Empty, Panel } from "../../ui/Panel";
import { useSetService } from "../../ui/ServiceSelect";
import { Sparkline } from "../../ui/Sparkline";
import { groupOf, type MetricGroup } from "./fleet";

export const LINE_COLORS = ["var(--wl-blue)", "var(--wl-green)", "var(--wl-orange)", "var(--wl-red)", "var(--wl-k-db)", "var(--wl-k-messaging)", "var(--wl-k-render)", "var(--wl-amber)", "var(--wl-k-browser)", "var(--wl-slate)"];

/** A trend from the first bucket with data, so a metric seen for an hour fills the line instead of a stub at its right edge. */
const sinceFirst = (values: (number | null)[]) => values.slice(Math.max(0, values.findIndex((v) => v !== null)));

const GROUP_LABEL: Record<MetricGroup, string> = { runtime: "Runtime", http: "HTTP", database: "Database", messaging: "Messaging", rpc: "RPC", kubernetes: "Kubernetes", custom: "Your metrics" };

/** On a narrow screen the chart sits above the list; a pick scrolls back up to it. */
const showChart = () => window.matchMedia("(max-width: 1180px)").matches && document.querySelector(".wl-metric-chart")?.scrollIntoView({ behavior: "smooth", block: "start" });

/** A dotted metric name that may break after each dot, so the end ("p99", "count") always shows. */
export function DottedName({ name }: { name: string }) {
  const parts = name.split(".");
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {p}
          {i < parts.length - 1 && <>.<wbr /></>}
        </span>
      ))}
    </>
  );
}

/** Who sends a metric: the service, or how many there are. */
const sendersOf = (m: MetricInfo) => (m.services.length === 1 ? m.services[0] : `${m.services.length} services`);

function MetricCard({ m, active }: { m: MetricInfo; active: boolean }) {
  const pick = () => (setQuery({ metric: m.name, group: null, stat: null }), showChart());
  return (
    <button type="button" className={`wl-metric-card${active ? " wl-active" : ""}`} aria-pressed={active} onClick={pick} title={[m.name, m.description, m.services.join(", ")].filter(Boolean).join("\n")}>
      <span className="wl-metric-name"><DottedName name={m.name} /></span>
      <span className="wl-metric-now">
        <strong>{m.lastText}</strong>
        <em>{sendersOf(m)} · {m.series} series</em>
      </span>
      <Sparkline values={sinceFirst(m.spark)} width={200} height={34} stretch />
    </button>
  );
}

/** The service filter of the metrics grid, when there is more than one to choose from. */
export function MetricServiceSelect({ model, params }: { model: MetricsModel; params: Record<string, string> }) {
  const services: [string, string][] = [["", "All services"], ...model.services.map((s): [string, string] => [s, s])];
  const [scope] = useServiceScope();
  const pick = useSetService();
  return model.services.length > 1 || scope ? <Select value={params.service ?? scope} options={services} onChange={pick} label="Service" small /> : null;
}

/** Every metric in the range as a small chart, grouped by area. */
export function MetricGrid({ model, params }: { model: MetricsModel; params: Record<string, string> }) {
  if (model.catalog.length === 0) {
    return <Panel><Empty title={params.q ? "No metric has this name" : "No metrics in this range"}>{params.q ? "Try fewer letters." : "Pick a wider range, or check that your services send metrics."}</Empty></Panel>;
  }
  return (
    <div>
      {(Object.keys(GROUP_LABEL) as MetricGroup[]).map((group) => {
        const list = model.catalog.filter((m) => groupOf(m) === group);
        return list.length === 0 ? null : (
          <section key={group} className="wl-metric-group">
            <h2>{GROUP_LABEL[group]} <span>{list.length}</span></h2>
            <div className="wl-metric-grid">{list.map((m) => <MetricCard key={m.name} m={m} active={params.metric === m.name} />)}</div>
          </section>
        );
      })}
    </div>
  );
}

/** "12.3 ms" in the metric's drawn unit. */
export const formatterOf = (unit: string) => (v: number) => fmtMetric(v, unit);
