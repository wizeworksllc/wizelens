import { fmtMetric } from "@wizeworks/lens-core/internal";
import { hrefTo } from "../../routes";
import { AlertOnThis } from "../../ui/AlertOnThis";
import { TimeChart } from "../../ui/TimeChart";
import { serviceHref } from "../services/serviceParts";
import type { FleetCell, FleetColumn } from "./fleet";
import { MiniChart } from "./MiniChart";

/** A histogram's alert reads p95, a counter's its rate, and any other metric's the average. */
const alertStat = (c: FleetCell, histogram: boolean) => (histogram ? "p95" : c.stat.unit.endsWith("/s") ? "rate" : "avg");

interface ServicePaneProps {
  service: string;
  columns: readonly FleetColumn[];
  /** The metric that gets the big chart. */
  shown: string;
  starts: number[];
  onShow: (key: string) => void;
  histograms: ReadonlySet<string>;
}

function Stat({ service, col, cell, big, starts, onShow }: { service: string; col: FleetColumn; cell: FleetCell; big: boolean; starts: number[]; onShow: (key: string) => void }) {
  const { stat } = cell;
  const format = (v: number) => fmtMetric(v, stat.unit);
  const line = { label: col.label, values: stat.spark };
  return (
    <section className={`wl-pane-stat${big ? " wl-active" : ""}`}>
      <h3>
        <button type="button" onClick={() => onShow(col.key)} aria-pressed={big}>{col.label}</button>
        <strong>{stat.lastText}</strong>
      </h3>
      {big ? (
        <>
          <TimeChart starts={starts} lines={[{ ...line, color: "var(--wl-blue)" }]} format={format} height={150} />
          <a href={hrefTo("metrics", [], { metric: stat.metric, service })}>Open {stat.metric}</a>
        </>
      ) : (
        <MiniChart lines={[line]} lead={col.label} starts={starts} format={format} height={44} />
      )}
    </section>
  );
}

/** Every runtime metric of one service over the same time. */
export function ServicePane({ service, columns, shown, starts, onShow, histograms }: ServicePaneProps) {
  const own = columns.filter((c) => c.cells.has(service));
  const main = own.find((c) => c.key === shown) ?? own[0];
  if (!main) return null;
  const { stat } = main.cells.get(service)!;
  const fields = { metric: "metric", metricName: stat.metric, metricStat: alertStat(main.cells.get(service)!, histograms.has(stat.metric)), metricService: service, name: `${service} ${main.label} is high` };
  return (
    <>
      {own.map((c) => <Stat key={c.key} service={service} col={c} cell={c.cells.get(service)!} big={c === main} starts={starts} onShow={onShow} />)}
      <div className="wl-pane-actions">
        <AlertOnThis fields={fields} />
        <a className="wl-btn wl-btn-sm" href={serviceHref(service)}>Open service</a>
      </div>
    </>
  );
}
