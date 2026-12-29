import type { InsightGroup } from "@wizeworks/lens-core/internal";
import { useData } from "../../data/hooks";
import { fmtAgo, fmtCount, fmtMs } from "../../format";
import { hrefTo, navigate } from "../../routes";
import { ImpactBadge } from "../../ui/Badges";
import { Empty, Panel, ViewAll } from "../../ui/Panel";
import { type Column, Table } from "../../ui/Table";

const columns = (now: number): Column<InsightGroup>[] => [
  { key: "impact", header: "Impact", cell: (g) => <ImpactBadge impact={g.impact} /> },
  { key: "title", header: "Insight", cardTitle: true, className: "wl-wrap", cell: (g) => <span className="wl-who"><strong>{g.title}</strong><small>{g.description}</small></span> },
  { key: "seen", header: "Seen in", num: true, cell: (g) => fmtCount(g.occurrences) },
  { key: "time", header: "Time", num: true, cell: (g) => fmtMs(g.totalMs) },
  { key: "last", header: "Last seen", className: "wl-nowrap", cell: (g) => fmtAgo(g.lastSeenMs, now) },
];

/** The top three insights, with a link to all of them. */
export function TopInsights({ insights, area }: { insights: InsightGroup[]; area?: string }) {
  const { updatedMs } = useData();
  return (
    <Panel title="Top Insights" flush action={<ViewAll href={hrefTo("insights", [], { area })} label="View all insights" />}>
      <Table columns={columns(updatedMs)} rows={insights.slice(0, 3)} rowKey={(g) => g.key} onRowClick={(g) => navigate(hrefTo("insights", [], { key: g.key }))} empty={<Empty>No problems found in this time range.</Empty>} />
    </Panel>
  );
}
