import { useMemo, useState, useSyncExternalStore } from "react";
import type { MetricsModel } from "@wizeworks/lens-core/internal";
import { setQuery } from "../../routes";
import { Modal } from "../../ui/Modal";
import { Empty, Panel } from "../../ui/Panel";
import { columnsOf, firstBucket, type FleetSort, sortedServices, trimmed } from "./fleet";
import { FleetCharts, FleetTable, type PickService } from "./FleetTable";
import { ServicePane } from "./ServicePane";

/** Room for the side panel beside the table; under it, a service opens in a window. The same width is in metrics.css. */
const WIDE = "(min-width: 1400px)";
const watchWide = (cb: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
const useWide = () => useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches);

/** The start time of each bucket of a trend. */
const startsOf = (w: { from: number; to: number }, n: number) => Array.from({ length: n }, (_, i) => w.from + ((w.to - w.from) / n) * i);

const pick: PickService = (service, key) => setQuery({ pick: service, show: key ?? null });

/** Every service at once: a chart per metric, a slim row per service, and all charts of the picked one. */
export function ServicesView({ model, params, find }: { model: MetricsModel; params: Record<string, string>; find: string }) {
  const wide = useWide();
  const from = firstBucket(model.runtime);
  const columns = useMemo(() => columnsOf(trimmed(model.runtime, from)), [model.runtime, from]);
  const [chosen, setSort] = useState<FleetSort | null>(null);
  const sort = chosen ?? { key: columns[0]?.key ?? "service", desc: true };
  const starts = startsOf(model.meta.window, model.runtime[0]?.stats[0]?.spark.length ?? 0).slice(from);
  const all = sortedServices(model.runtime.map((r) => r.service), columns, sort);
  const services = all.filter((s) => s.toLowerCase().includes(find.trim().toLowerCase()));
  const asked = params.pick && all.includes(params.pick) ? params.pick : null;
  const open = asked ?? (wide ? (services[0] ?? null) : null);
  const histograms = useMemo(() => new Set(model.catalog.filter((m) => m.display === "percentiles").map((m) => m.name)), [model.catalog]);
  const pane = open && <ServicePane service={open} columns={columns} shown={params.show ?? ""} starts={starts} onShow={(key) => pick(open, key)} histograms={histograms} />;
  return (
    <>
      <FleetCharts columns={columns} starts={starts} onPick={pick} />
      <div className="wl-metric-split">
        {services.length > 0 ? <FleetTable services={services} columns={columns} sort={sort} onSort={setSort} picked={open} onPick={pick} /> : <Panel><Empty title="No service has this name">Try fewer letters.</Empty></Panel>}
        {wide && open && <Panel title={open} className="wl-metric-side">{pane}</Panel>}
      </div>
      {!wide && open && <Modal title={open} onClose={() => setQuery({ pick: null, show: null })}>{pane}</Modal>}
    </>
  );
}
