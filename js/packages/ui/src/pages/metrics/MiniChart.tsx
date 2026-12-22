import { type PointerEvent, useState } from "react";
import { fmtBucket } from "../../format";
import { areaPath, linePath, maxOf } from "../../ui/chartMath";

export interface MiniLine {
  label: string;
  values: readonly (number | null)[];
}

interface MiniChartProps {
  lines: readonly MiniLine[];
  /** The line drawn in color; the others stay gray behind it. */
  lead: string | null;
  starts: readonly number[];
  format: (v: number) => string;
  height: number;
  onPick?: (label: string) => void;
}

const W = 100;
const H = 100;
const xOf = (n: number) => (i: number) => (n > 1 ? (i / (n - 1)) * W : W / 2);
const yOf = (max: number) => (v: number) => H - 2 - (v / max) * (H - 6);

/** The line nearest to the pointer at one time. */
function nearest(lines: readonly MiniLine[], i: number, y: number, toY: (v: number) => number): MiniLine | null {
  const here = lines.filter((l) => l.values[i] != null);
  return here.reduce<MiniLine | null>((a, b) => (!a || Math.abs(toY(b.values[i]!) - y) < Math.abs(toY(a.values[i]!) - y) ? b : a), null);
}

/** A small chart without axes: every service as a thin gray line, and one in color. Pointing names the nearest line. */
export function MiniChart({ lines, lead, starts, format, height, onPick }: MiniChartProps) {
  const [at, setAt] = useState<{ i: number; line: MiniLine } | null>(null);
  const n = starts.length;
  const x = xOf(n);
  const y = yOf(maxOf(lines.map((l) => l.values)) || 1);
  const main = lines.find((l) => l.label === lead);
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))));
    const line = nearest(lines, i, ((e.clientY - r.top) / r.height) * H, y);
    setAt(line && { i, line });
  };
  const path = (l: MiniLine, cls: string) => <path key={cls + l.label} className={cls} d={linePath(l.values, x, y)} />;
  const span = n > 1 ? starts[n - 1]! - starts[0]! : 0;
  return (
    <div className={`wl-mini${onPick ? " wl-clickable" : ""}`} style={{ height }} onPointerMove={onMove} onPointerLeave={() => setAt(null)} onClick={() => at && onPick?.(at.line.label)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <path className="wl-mini-grid" d={`M0 ${H - 2}H${W}M0 ${H / 2}H${W}`} />
        {lines.filter((l) => l !== main).map((l) => path(l, "wl-mini-line"))}
        {main && lines.length === 1 && <path className="wl-mini-area" d={areaPath(main.values, x, y, H)} />}
        {main && path(main, "wl-mini-lead")}
        {at && at.line !== main && path(at.line, "wl-mini-hover")}
        {at && <path className="wl-mini-cursor" d={`M${x(at.i)} 0V${H}`} />}
      </svg>
      {at && (
        <div className="wl-chart-tip" style={at.i < n / 2 ? { left: `calc(${x(at.i)}% + 12px)` } : { right: `calc(${100 - x(at.i)}% + 12px)` }}>
          <strong>{fmtBucket(starts[at.i]!, span)}</strong>
          <div>
            <span>{at.line.label}</span>
            <b>{format(at.line.values[at.i]!)}</b>
          </div>
        </div>
      )}
    </div>
  );
}
