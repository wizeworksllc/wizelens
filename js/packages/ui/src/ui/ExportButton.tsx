import { useState } from "react";
import { Upload } from "lucide-react";
import type { ModelOf } from "@wizeworks/lens-core/internal";
import { downloadCsv } from "../data/csv";
import { EXPORTS, type ExportPage } from "../data/exports";
import { useHost, useRange } from "../data/host";
import { loadPageModel } from "../data/models";
import { useRoute } from "../routes";

export const EXPORT_MAX = 5000;

/** Downloads the CSV text that `load` makes. */
export function CsvButton({ name, load, disabled = false }: { name: string; load: () => Promise<string>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    void load().then((csv) => downloadCsv(name, csv)).finally(() => setBusy(false));
  };
  return (
    <button type="button" className="wl-btn wl-btn-sm" onClick={run} disabled={disabled || busy} title={`Download as CSV (up to ${EXPORT_MAX.toLocaleString()} rows)`}>
      <Upload aria-hidden="true" /> Export
    </button>
  );
}

/** Downloads what the page lists, with its filters, as CSV (up to 5000 rows). Built in the browser. */
export function ExportButton({ page, disabled = false }: { page: ExportPage; disabled?: boolean }) {
  const [range] = useRange();
  const server = useHost().has("serverStats");
  const query = useRoute().query;
  const load = async () => {
    const params = { ...Object.fromEntries(query), page: "1", size: String(EXPORT_MAX) };
    return (EXPORTS[page] as (x: ModelOf<typeof page>) => string)(await loadPageModel(page, params, range, server));
  };
  return <CsvButton name={page} load={load} disabled={disabled} />;
}
