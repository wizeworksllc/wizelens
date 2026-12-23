import type { ComponentRow, PageInfo, RouteIssue, RouteRow } from "@wizeworks/lens-core/internal";
import { fmtCount, fmtMs } from "../../format";
import { navigate, routeHref, traceHref } from "../../routes";
import { CountBadge, DotText, ImpactBadge, type Tone } from "../../ui/Badges";
import { Empty, Panel } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";
import { RenderSearch } from "./RenderSearch";

const ISSUE: Record<RouteIssue, { tone: Tone; label: string }> = {
  none: { tone: "success", label: "None" },
  minor: { tone: "warning", label: "Minor" },
  high: { tone: "danger", label: "High" },
};

// Render time counts route changes too; the load parts come from full page loads only, so they can be larger.
const LOADS_ONLY = "Full page loads only";
const hint = (text: string, title: string) => <span title={title}>{text}</span>;

const ROUTE_COLUMNS: Column<RouteRow>[] = [
  { key: "route", header: "Route", cell: (r) => <span className="wl-mono">{r.route}</span>, sort: (r) => r.route },
  { key: "views", header: "Page Views", num: true, cell: (r) => fmtCount(r.views), sort: (r) => r.views },
  { key: "render", label: "Avg. Render Time", header: hint("Avg. Render Time", "Full page loads and in-app route changes"), num: true, cell: (r) => fmtMs(r.avgRenderMs), sort: (r) => r.avgRenderMs ?? -1 },
  { key: "ssr", label: "Server Response", header: hint("Server Response", `${LOADS_ONLY}: the server's time to send the first byte`), num: true, cell: (r) => fmtMs(r.avgSsrMs), sort: (r) => r.avgSsrMs ?? -1 },
  { key: "hydration", label: "Hydration Time", header: hint("Hydration Time", LOADS_ONLY), num: true, cell: (r) => fmtMs(r.avgHydrationMs), sort: (r) => r.avgHydrationMs ?? -1 },
  { key: "lcp", label: "LCP", header: hint("LCP", "Largest Contentful Paint. " + LOADS_ONLY), num: true, cell: (r) => fmtMs(r.avgLcpMs), sort: (r) => r.avgLcpMs ?? -1 },
  { key: "images", label: "Large Images", header: hint("Large Images", "Images larger than they are shown"), num: true, cell: (r) => (r.largeImages ? fmtCount(r.largeImages) : "–"), sort: (r) => r.largeImages },
  { key: "cls", header: "Layout Shift", num: true, cell: (r) => (r.avgCls === null ? "–" : r.avgCls.toFixed(2)), sort: (r) => r.avgCls ?? -1 },
  {
    key: "issue",
    header: "Issues",
    cell: (r) => (
      <span title={r.issues.join("\n") || undefined}>
        <DotText tone={ISSUE[r.issue].tone} colorText={r.issue === "high"}>{ISSUE[r.issue].label}</DotText>
      </span>
    ),
    sort: (r) => r.issues.length,
  },
  { key: "count", header: <span className="wl-sr-only">Issue count</span>, num: true, cell: (r) => <CountBadge n={r.issues.length} /> },
];

const COMPONENT_COLUMNS: Column<ComponentRow>[] = [
  { key: "name", header: "Component", cell: (c) => <span className="wl-mono">{c.name}</span>, sort: (c) => c.name },
  { key: "renders", header: "Render Count", num: true, cell: (c) => fmtCount(c.renders), sort: (c) => c.renders },
  { key: "avg", header: "Avg. Render Time", num: true, cell: (c) => fmtMs(c.avgMs), sort: (c) => c.avgMs },
  { key: "self", header: "Self Time", num: true, cell: (c) => fmtMs(c.selfMs), sort: (c) => c.selfMs },
  { key: "total", header: "Total Time", num: true, cell: (c) => fmtMs(c.totalMs), sort: (c) => c.totalMs },
  { key: "impact", header: "Impact", cell: (c) => <ImpactBadge impact={c.impact} />, sort: (c) => ({ high: 3, medium: 2, low: 1 })[c.impact] },
  { key: "issues", header: "Issues", cell: (c) => <span title={c.issues.join("\n") || undefined}>{c.issues[0] ?? "–"}</span>, sort: (c) => c.issues.length },
  { key: "count", header: <span className="wl-sr-only">Issue count</span>, num: true, cell: (c) => <CountBadge n={c.issues.length} /> },
];

export function RouteTable({ routes, paging }: { routes: RouteRow[]; paging: PageInfo }) {
  return (
    <Panel flush title={`Pages & Routes (${fmtCount(paging.total)})`}>
      <RenderSearch />
      <Table
        columns={ROUTE_COLUMNS}
        rows={routes}
        served={{ info: paging, noun: "routes" }}
        rowKey={(r) => r.route}
        onRowClick={(r) => navigate(routeHref(r.route))}
        empty={<Empty title="No page views in this range" />}
      />
    </Panel>
  );
}

export function ComponentTable({ components, paging, hasReact }: { components: ComponentRow[]; paging: PageInfo; hasReact: boolean }) {
  const empty = hasReact ? (
    <Empty title="No component renders in this range" />
  ) : (
    <Empty title="No React render data">
      No page in this range sent React render data, so this table stays empty for apps built without React. In a React app, add <code className="wl-mono">import "@wizeworks/lens-react/install";</code> as the first line of main.tsx. Component timings work in React development builds.
    </Empty>
  );
  return (
    <Panel flush title={`Component Hotspots (${fmtCount(paging.total)})`}>
      {hasReact && <RenderSearch />}
      <Table
        columns={COMPONENT_COLUMNS}
        rows={components}
        served={{ info: paging, noun: "components" }}
        rowKey={(c) => c.name}
        onRowClick={(c) => navigate(traceHref(c.exampleTraceId))}
        empty={empty}
      />
    </Panel>
  );
}
