import { type ReactNode, useState } from "react";
import { FilterPanel } from "./FilterPanel";
import { SearchInput } from "./Controls";
import { matchesText } from "./Selection";

/** Lists up to this long fit one page: a search box over them would only add clutter. */
const LONG = 15;

/** Search over a list the browser holds whole. The box shows only when the list is longer than one page. */
export interface TableFind<T> {
  placeholder: string;
  /** The texts of a row that the search reads. */
  text: (row: T) => (string | null | undefined)[];
  /** Selects beside the search box, and the values that count as set. */
  filters?: ReactNode;
  active?: readonly unknown[];
  /** Rows before `filters` took some away, so the box does not go when few are left. */
  total?: number;
}

/** The rows that match, and the search box to show above the table (null for a short list). */
export function useFind<T>(rows: readonly T[], find: TableFind<T> | undefined, onChange: () => void): { found: readonly T[]; box: ReactNode; text: string } {
  const [text, setText] = useState("");
  if (!find || (find.total ?? rows.length) <= LONG) return { found: rows, box: null, text: "" };
  const box = (
    <FilterPanel active={find.filters ? (find.active ?? []) : undefined}>
      <SearchInput value={text} onChange={(v) => (setText(v), onChange())} placeholder={find.placeholder} />
      {find.filters}
    </FilterPanel>
  );
  return { found: text.trim() ? rows.filter((r) => matchesText(text, ...find.text(r))) : rows, box, text };
}
