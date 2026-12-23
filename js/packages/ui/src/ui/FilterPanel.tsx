import { type ReactNode, useState } from "react";
import { SlidersHorizontal } from "lucide-react";

/** A table's search and filters, at the top of its card. In a narrow card only the search box and a "Filters (n)" button show; without `active` everything always shows. */
export function FilterPanel({ active, children }: { active?: readonly unknown[]; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const n = (active ?? []).filter((v) => v !== "" && v !== null && v !== undefined && v !== false).length;
  return (
    <div className="wl-filter-bar">
      <div className={`wl-filters${open || !active ? " wl-filters-open" : ""}`}>
        {active && (
          <button type="button" className="wl-btn wl-filters-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <SlidersHorizontal aria-hidden="true" /> {open ? "Hide" : n ? `Filters (${n})` : "Filters"}
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
