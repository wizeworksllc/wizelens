import { type CSSProperties, useRef } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { fmtMetric } from "@wizeworks/lens-core/internal";
import { Panel } from "../../ui/Panel";
import { useScrollFocus } from "../../ui/scrollFocus";
import { Sparkline } from "../../ui/Sparkline";
import { chartedOf, type FleetColumn, type FleetSort } from "./fleet";
import { MiniChart } from "./MiniChart";

/** Open one service, and one of its metrics. */
export type PickService = (service: string, key?: string) => void;

function FleetChart({ col, starts, onPick }: { col: FleetColumn; starts: readonly number[]; onPick: PickService }) {
  const format = (v: number) => fmtMetric(v, col.unit);
  const lines = [...col.cells].filter(([, c]) => c.value !== null).map(([label, c]) => ({ label, values: c.values }));
  const peak = Math.max(col.max, ...lines.flatMap((l) => l.values.map((v) => v ?? 0)));
  return (
    <Panel className="wl-fleet-chart">
      <div className="wl-fleet-top">
        <h2>{col.label}</h2>
        <span>Peak {format(peak)}</span>
      </div>
      {col.lead && (
        <button type="button" className="wl-fleet-lead" onClick={() => onPick(col.lead!, col.key)}>
          <strong>{format(col.max)}</strong> <span>{col.lead}</span>
        </button>
      )}
      <MiniChart lines={lines} lead={col.lead} starts={starts} format={format} height={88} onPick={(service) => onPick(service, col.key)} />
    </Panel>
  );
}

/** All services on one chart per metric; the highest one now is named and in color. */
export function FleetCharts({ columns, starts, onPick }: { columns: readonly FleetColumn[]; starts: readonly number[]; onPick: PickService }) {
  return (
    <div className="wl-fleet-charts">
      {chartedOf(columns).map((c) => <FleetChart key={c.key} col={c} starts={starts} onPick={onPick} />)}
    </div>
  );
}

function Head({ id, label, few = false, sort, onSort }: { id: string; label: string; few?: boolean; sort: FleetSort; onSort: (s: FleetSort) => void }) {
  const active = sort.key === id;
  const Arrow = sort.desc ? ArrowDown : ArrowUp;
  return (
    <th className={few ? "wl-fleet-few" : undefined} aria-sort={active ? (sort.desc ? "descending" : "ascending") : "none"} title={label}>
      <button type="button" onClick={() => onSort({ key: id, desc: active ? !sort.desc : id !== "service" })}>
        {label}
        {active && <Arrow aria-hidden="true" />}
      </button>
    </th>
  );
}

function Cell({ col, service, onPick }: { col: FleetColumn; service: string; onPick: PickService }) {
  const cell = col.cells.get(service);
  if (!cell) return <td className="wl-fleet-none">–</td>;
  const share = col.uneven && cell.value !== null && col.max > 0 ? cell.value / col.max : 0;
  return (
    <td className={share > 0.6 ? "wl-fleet-high" : undefined} style={share > 0 ? { background: `color-mix(in srgb, var(--wl-accent) ${Math.round(share * 22)}%, transparent)` } : undefined}>
      <button type="button" onClick={() => onPick(service, col.key)} aria-label={`${service}, ${col.label}, ${cell.stat.lastText}`} title={cell.stat.metric}>
        <span>{cell.stat.lastText}</span>
        {!col.few && <Sparkline values={cell.stat.spark} width={96} height={22} stretch />}
      </button>
    </td>
  );
}

interface FleetTableProps {
  services: readonly string[];
  columns: readonly FleetColumn[];
  sort: FleetSort;
  onSort: (s: FleetSort) => void;
  picked: string | null;
  onPick: PickService;
}

/** One slim row per service: the newest value and the trend of each runtime metric. */
export function FleetTable({ services, columns, sort, onSort, picked, onPick }: FleetTableProps) {
  const wrap = useRef<HTMLDivElement>(null);
  useScrollFocus(wrap, "services, scrolls sideways");
  return (
    <div className="wl-panel wl-fleet-wrap" ref={wrap}>
      <table className="wl-fleet-table" style={{ "--wl-cols": columns.length } as CSSProperties}>
        <thead>
          <tr>
            <Head id="service" label="Service" sort={sort} onSort={onSort} />
            {columns.map((c) => <Head key={c.key} id={c.key} label={c.label} few={c.few} sort={sort} onSort={onSort} />)}
          </tr>
        </thead>
        <tbody>
          {services.map((s) => (
            <tr key={s} className={s === picked ? "wl-active" : undefined}>
              <th scope="row"><button type="button" onClick={() => onPick(s)} title={s}>{s}</button></th>
              {columns.map((c) => <Cell key={c.key} col={c} service={s} onPick={onPick} />)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
