import { useRoute, setQuery } from "../../routes";
import { SearchInput, Select } from "../../ui/Controls";
import { FilterPanel } from "../../ui/FilterPanel";
import { KIND_LABEL } from "./serviceParts";

const KINDS: [string, string][] = [["", "All kinds"], ...Object.entries(KIND_LABEL)];
const STATUSES: [string, string][] = [["", "All statuses"], ["unhealthy", "Unhealthy"], ["degraded", "Degraded"], ["healthy", "Healthy"], ["idle", "Idle"]];

/** Search, kind, and status of the services table. The map below it always shows every service. */
export function ServiceFilters() {
  const { query } = useRoute();
  const [q, kind, status] = [query.get("q") ?? "", query.get("kind") ?? "", query.get("status") ?? ""];
  const pick = (updates: Record<string, string | null>) => setQuery({ ...updates, page: null });
  return (
    <FilterPanel active={[kind, status]}>
      <SearchInput value={q} onChange={(v) => pick({ q: v || null })} placeholder="Find a service or database" />
      <Select value={kind} options={KINDS} onChange={(v) => pick({ kind: v || null })} label="Kind" />
      <Select value={status} options={STATUSES} onChange={(v) => pick({ status: v || null })} label="Status" />
    </FilterPanel>
  );
}
