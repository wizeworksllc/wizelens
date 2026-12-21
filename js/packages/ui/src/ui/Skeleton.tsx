import type { CSSProperties } from "react";

/** One placeholder block. Width and height are CSS lengths. */
export function Bone({ w = "100%", h, text = false, round = false }: { w?: string; h?: string; text?: boolean; round?: boolean }) {
  const style: CSSProperties = { width: w, ...(h ? { height: h } : {}) };
  return <span className={`wl-skel${text ? " wl-skel-text" : ""}${round ? " wl-skel-round" : ""}`} style={style} />;
}

/** Number cards: a label, a big number, and a line under it, the size of a real card. */
export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="wl-grid wl-skel-cards">
      {Array.from({ length: count }, (_, i) => (
        <section key={i} className="wl-panel wl-skel-stack">
          <Bone w="45%" text />
          <Bone w="60%" h="28px" />
          <Bone w="80%" text />
        </section>
      ))}
    </div>
  );
}

const BARS = [40, 55, 48, 62, 70, 58, 66, 80, 72, 60, 52, 68, 75, 64, 58, 70];

/** A panel with a title and a chart, a table, or lines. */
export function PanelSkeleton({ kind = "table", rows = 6 }: { kind?: "chart" | "table" | "lines"; rows?: number }) {
  if (kind === "table") return <TableSkeleton rows={rows} />;
  return (
    <section className="wl-panel wl-skel-panel">
      <div className="wl-panel-head"><Bone w="30%" text /></div>
      {kind === "chart" ? (
        <div className="wl-skel-chart">{BARS.map((h, i) => <Bone key={i} h={`${h}%`} />)}</div>
      ) : (
        <div className="wl-skel-stack">{Array.from({ length: rows }, (_, i) => <Bone key={i} w={`${90 - ((i * 17) % 40)}%`} text />)}</div>
      )}
    </section>
  );
}

/** A full-width table: one wide column and three narrow ones per row. */
export function TableSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <section className="wl-panel wl-panel-flush">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="wl-skel-row">
          <Bone w={`${85 - ((i * 13) % 35)}%`} text />
          <Bone w="70%" text />
          <Bone w="55%" text />
          <Bone w="40%" text />
        </div>
      ))}
    </section>
  );
}

export type SkeletonLayout = "overview" | "detail" | "list" | "chart-list";

/** A page's shape while its first numbers load. Screen readers hear one "Loading" line. */
export function PageSkeleton({ layout = "list", what }: { layout?: SkeletonLayout; what: string }) {
  return (
    <div className="wl-skel-page" aria-busy="true">
      <span className="wl-sr-only" role="status">Loading {what}…</span>
      {layout === "overview" && <CardsSkeleton count={6} />}
      {layout === "detail" && <CardsSkeleton count={4} />}
      {layout === "overview" ? (
        <div className="wl-grid wl-ov-top"><PanelSkeleton kind="chart" /><PanelSkeleton kind="lines" /></div>
      ) : layout !== "list" && <PanelSkeleton kind="chart" />}
      {layout === "overview" ? (
        <div className="wl-grid wl-ov-mid"><TableSkeleton rows={5} /><TableSkeleton rows={5} /></div>
      ) : <TableSkeleton rows={layout === "list" ? 10 : 6} />}
    </div>
  );
}
