import { useRoute } from "../../routes";
import { SearchInput } from "../../ui/Controls";
import { FilterPanel } from "../../ui/FilterPanel";
import { useSearchText } from "../../ui/useSearchText";

/** One search for both tables of the page, shown in each. */
export function RenderSearch() {
  const [text, setText] = useSearchText(useRoute().query.get("q") ?? "", { rtpage: null, cmppage: null });
  return (
    <FilterPanel>
      <SearchInput value={text} onChange={setText} placeholder="Search routes and components…" />
    </FilterPanel>
  );
}
