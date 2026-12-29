import { ANOMALY_LABEL, type AnomalyMetric, type Sensitivity } from "@wizeworks/lens-core/internal";
import { useServiceScope } from "../../data/prefs";
import { setQuery, useRoute } from "../../routes";
import { SearchInput, Select } from "../../ui/Controls";
import { FilterPanel } from "../../ui/FilterPanel";
import { ServiceSelect } from "../../ui/ServiceSelect";
import { useSearchText } from "../../ui/useSearchText";
import { CAUSE_LABEL } from "./problemParts";

const STATUSES: [string, string][] = [["", "All Statuses"], ["ongoing", "Ongoing"], ["over", "Over"]];
const METRICS: [string, string][] = [["", "All Metrics"], ...(Object.entries(ANOMALY_LABEL) as [AnomalyMetric, string][])];
const CAUSES: [string, string][] = [["", "All Causes"], ...Object.entries(CAUSE_LABEL), ["none", "None found"]];
const SENSITIVITY: [Sensitivity, string][] = [["high", "High sensitivity"], ["medium", "Medium sensitivity"], ["low", "Low sensitivity"]];

/** The table's filters. They live in the address bar, and the server applies them. */
export function ProblemFilters({ sensitivity }: { sensitivity: Sensitivity }) {
  const q = useRoute().query;
  const [scope] = useServiceScope();
  const [text, setText] = useSearchText(q.get("q") ?? "", { page: null });
  const pick = (key: string) => (v: string) => setQuery({ [key]: v || null, page: null });
  const chosen = (q.get("sensitivity") as Sensitivity | null) ?? sensitivity;
  return (
    <FilterPanel active={[q.get("service") ?? scope, q.get("status"), q.get("metric"), q.get("cause"), q.get("sensitivity")]}>
      <ServiceSelect value={q.get("service") ?? scope} />
      <Select label="Status" value={q.get("status") ?? ""} options={STATUSES} onChange={pick("status")} />
      <Select label="Metric" value={q.get("metric") ?? ""} options={METRICS} onChange={pick("metric")} />
      <Select label="Suspected Cause" value={q.get("cause") ?? ""} options={CAUSES} onChange={pick("cause")} />
      <Select label="Sensitivity" value={chosen} options={SENSITIVITY} onChange={(v) => setQuery({ sensitivity: v === "medium" ? null : v, page: null })} />
      <SearchInput value={text} onChange={setText} placeholder="Search by problem, service, endpoint, or cause…" />
    </FilterPanel>
  );
}
