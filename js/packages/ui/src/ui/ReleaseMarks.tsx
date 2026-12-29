import type { Release } from "@wizeworks/lens-core/internal";
import { fmtDateTime } from "../format";

/** Markers drawn with labels; more than this and only the lines show. */
const MAX_LABELS = 6;

export interface ReleaseMarksProps {
  releases: readonly Release[];
  starts: readonly number[];
  /** X of a fractional bucket index. */
  at: (index: number) => number;
  top: number;
  base: number;
}

/** Where a time falls in the buckets, as a fractional index; null outside them. */
export function releaseIndex(starts: readonly number[], ms: number): number | null {
  if (starts.length < 2) return null;
  const size = starts[1]! - starts[0]!;
  const i = (ms - starts[0]!) / size;
  return i >= 0 && i < starts.length ? i : null;
}

/** Releases less than a bucket apart share one line, so services that ship together draw one marker. */
function groupsOf(releases: readonly Release[], starts: readonly number[]): { index: number; list: Release[] }[] {
  const placed = releases.flatMap((r) => {
    const i = releaseIndex(starts, r.firstMs);
    return i === null ? [] : [{ i, r }];
  });
  const out: { index: number; last: number; list: Release[] }[] = [];
  for (const { i, r } of placed.sort((a, b) => a.i - b.i)) {
    const g = out[out.length - 1];
    if (g && i - g.last < 1) {
      g.list.push(r);
      g.last = i;
    } else out.push({ index: i, last: i, list: [r] });
  }
  return out;
}

const LABEL_MAX = 16;
/** About the width of one letter of a label, and its gap to the line. */
const LETTER = 6.5;
const GAP = 4;

/** A version short enough for a chart: a commit id as its first 7 letters, else cut. The tooltip has it whole. */
export function shortVersion(version: string): string {
  if (/^[0-9a-f]{12,}$/i.test(version)) return version.slice(0, 7);
  return version.length > LABEL_MAX ? `${version.slice(0, LABEL_MAX - 1)}…` : version;
}

const labelOf = (list: readonly Release[]) => (list.length === 1 ? shortVersion(list[0]!.version) : `${list.length} releases`);

/** Where each label goes: right of its line, else left of it, else nowhere. No label leaves the plot or covers another one or a line. */
export function placeLabels(marks: readonly { x: number; text: string }[], left: number, right: number): ({ x: number; anchor: "start" | "end" } | null)[] {
  let taken = left;
  return marks.map(({ x, text }, i) => {
    const room = text.length * LETTER + GAP;
    const fitsRight = x + room <= (marks[i + 1]?.x ?? right);
    const fitsLeft = x - room >= taken;
    taken = fitsRight ? x + room : x;
    return fitsRight ? { x: x + GAP, anchor: "start" } : fitsLeft ? { x: x - GAP, anchor: "end" } : null;
  });
}

/** A dashed line and the version at the time each release first sent data. */
export function ReleaseMarks({ releases, starts, at, top, base }: ReleaseMarksProps) {
  const groups = groupsOf(releases, starts);
  const marks = groups.map(({ index, list }) => ({ x: at(index), text: labelOf(list) }));
  const labels = groups.length <= MAX_LABELS ? placeLabels(marks, at(0), at(starts.length)) : [];
  return (
    <g className="wl-release-marks">
      {groups.map(({ index, list }, i) => {
        const { x, text } = marks[i]!;
        const label = labels[i];
        return (
          <g key={index}>
            <title>{list.map((r) => `${r.service} ${r.version}, first seen ${fmtDateTime(r.firstMs)}`).join("\n")}</title>
            <line x1={x} x2={x} y1={top} y2={base} className="wl-release-line" />
            {label && <text x={label.x} y={top + 9} textAnchor={label.anchor} className="wl-release-label">{text}</text>}
          </g>
        );
      })}
    </g>
  );
}
