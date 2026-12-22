import { useEffect, useMemo, useState } from "react";
import type { MetricsModel } from "@wizeworks/lens-core/internal";
import { fmtCount } from "../../format";
import { type MetricsState, useMetricsModel } from "../../data/metrics";
import { setQuery, useRoute } from "../../routes";
import { SearchInput } from "../../ui/Controls";
import { Empty, PageHeader, Panel, TabBar } from "../../ui/Panel";
import { viewOf } from "./fleet";
import { MetricChart } from "./MetricChart";
import { MetricGrid, MetricServiceSelect } from "./MetricParts";
import { ServicesView } from "./ServicesView";
import "../../styles/pages/metrics.css";

function Banners({ state }: { state: MetricsState }) {
  const sampled = state.model?.meta.sampled;
  return (
    <>
      {state.loading && <div className="wl-banner wl-banner-info">Loading metrics…</div>}
      {state.error && <div className="wl-banner wl-banner-error">Could not load metrics: {state.error}</div>}
      {sampled && (
        <div className="wl-banner wl-banner-info">
          Based on the newest {fmtCount(sampled.used)} of {fmtCount(sampled.total)} points in this range. Pick a shorter range for exact numbers.
        </div>
      )}
      {state.clipped && <div className="wl-banner wl-banner-info">This app keeps metrics for one hour, so this page shows the last hour. Send them to a hub or the cloud for longer history.</div>}
    </>
  );
}

function NoMetrics() {
  return (
    <Panel>
      <Empty title="This host does not keep metrics">
        Update the WizeLens add-on, or send OpenTelemetry metrics to a WizeLens hub or the cloud at <code>/v1/metrics</code>.
      </Empty>
    </Panel>
  );
}

type View = ReturnType<typeof viewOf>;

interface HalfProps {
  model: MetricsModel;
  params: Record<string, string>;
  view: View;
  find: string;
}

/** The two halves of the page, and the search of the one that shows. */
function Bar({ model, params, view, find, onFind }: HalfProps & { onFind: (v: string) => void }) {
  const first = model.catalog[0]?.name ?? null;
  const show = (v: View) => v !== view && setQuery({ metric: v === "metrics" ? first : null, q: null, group: null, stat: null, where: null, pick: null, show: null });
  const tabs: [View, string][] = [["services", `Services (${model.runtime.length})`], ["metrics", "All metrics"]];
  return (
    <div className="wl-metric-bar">
      {model.runtime.length > 0 && <TabBar tabs={tabs} value={view} onChange={show} />}
      {view === "services" ? <SearchInput value={find} onChange={onFind} placeholder="Find a service" /> : <SearchInput value={params.q ?? ""} onChange={(q) => setQuery({ q: q || null })} placeholder="Find a metric" />}
      {view === "metrics" && <MetricServiceSelect model={model} params={params} />}
    </div>
  );
}

function Body({ model, params, view, find }: HalfProps) {
  const first = model.catalog[0]?.name;
  // The metrics half always has a chart: with none picked, the first metric opens.
  useEffect(() => void (view === "metrics" && !params.metric && first && setQuery({ metric: first })), [view, params.metric, first]);
  if (view === "services") return <ServicesView model={model} params={params} find={find} />;
  return (
    <div className="wl-metric-split wl-metric-all">
      <MetricGrid model={model} params={params} />
      <MetricChart detail={model.selected} />
    </div>
  );
}

/** Every service's runtime metrics at once, or every metric as a small chart with the chosen one beside it. */
export function MetricsPage() {
  const state = useMetricsModel();
  const { query } = useRoute();
  const key = query.toString();
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(key)), [key]);
  const [find, setFind] = useState("");
  const model = state.model;
  const half = model && { model, params, find, view: viewOf(params.metric, model.runtime.length) };
  return (
    <div className="wl-metrics-page">
      <PageHeader title="Metrics" subtitle="CPU, memory, garbage collection, request times, and your own counters, per service.">
        {half && <Bar {...half} onFind={setFind} />}
      </PageHeader>
      <Banners state={state} />
      {state.source === "none" && <NoMetrics />}
      {half && <Body {...half} />}
    </div>
  );
}
