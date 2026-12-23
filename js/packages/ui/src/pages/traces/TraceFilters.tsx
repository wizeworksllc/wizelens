import { FilterPanel } from "../../ui/FilterPanel";
import { RotateCcw } from "lucide-react";
import { DURATION_OPTIONS, type TraceFilter } from "@wizeworks/lens-core/internal";
import { setQuery, useRoute } from "../../routes";
import { Select } from "../../ui/Controls";
import { ListQueryBar } from "../../ui/ListQueryBar";
import { ServiceSelect } from "../../ui/ServiceSelect";

const STATUSES: [string, string][] = [["", "All Statuses"], ["error", "Failed"], ["ok", "Succeeded"]];

/** Service, status, duration, and text of the trace list. */
export function TraceFilters({ filter }: { filter: TraceFilter }) {
  const q = useRoute().query.get("q") ?? "";
  const set = (key: string) => (value: string) => setQuery({ [key]: value || null, page: null });
  const reset = () => setQuery({ status: null, duration: null, sort: null, q: null, page: null });
  return (
    <FilterPanel active={[filter.service, filter.status, filter.duration]}>
      <ServiceSelect value={filter.service} />
      <Select label="Status" value={filter.status} onChange={set("status")} options={STATUSES} />
      <Select label="Duration" value={filter.duration} onChange={set("duration")} options={DURATION_OPTIONS} />
      <ListQueryBar value={q} reset={{ trace: null }} placeholder="ID, path, or service; or service:api duration:>2s" />
      <button type="button" className="wl-btn" onClick={reset}>
        <RotateCcw aria-hidden="true" /> Reset
      </button>
    </FilterPanel>
  );
}
