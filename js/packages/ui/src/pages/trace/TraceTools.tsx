import { useMemo, useState } from "react";
import { Download, GitCompare } from "lucide-react";
import { type Trace, tracePath } from "@wizeworks/lens-core/internal";
import { usePageModelOf } from "../../data/models";
import { fmtMs, fmtTime, shortId } from "../../format";
import { hrefTo, navigate } from "../../routes";

/** Save the whole trace (spans, logs, attributes) as a JSON file. */
export function DownloadButton({ trace }: { trace: Trace }) {
  const save = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(trace, null, 2)], { type: "application/json" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `trace-${trace.traceId}.json` });
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <button type="button" className="wl-btn" onClick={save} title="Download this trace as JSON">
      <Download aria-hidden="true" /> JSON
    </button>
  );
}

const TRACE_ID = /^[0-9a-f]{32}$/;

const SAME_SHOWN = 5;

/** The newest traces of the same request, asked for when the menu opens. */
function SameRequests({ trace, onPick }: { trace: Trace; onPick: (traceId: string) => void }) {
  const path = tracePath(trace);
  const params = useMemo(() => ({ q: path, size: "20" }), [path]);
  const { model } = usePageModelOf("traces", params);
  const same = (model?.recent ?? []).filter((t) => t.path === path && t.traceId !== trace.traceId).slice(0, SAME_SHOWN);
  if (same.length === 0) return null;
  return (
    <>
      <div className="wl-menu-head">Same request, newest</div>
      {same.map((t) => (
        <button key={t.traceId} type="button" className="wl-menu-item" onClick={() => onPick(t.traceId)}>
          <span className="wl-mono">{shortId(t.traceId)}</span>
          <span className="wl-muted wl-small">{fmtTime(t.startMs)} · {fmtMs(t.durationMs)}</span>
        </button>
      ))}
    </>
  );
}

/** Pick another trace to compare with: a pasted id, or a recent trace with the same name. */
export function CompareButton({ trace }: { trace: Trace }) {
  const [open, setOpen] = useState(false);
  const [id, setId] = useState("");
  const go = (other: string) => navigate(hrefTo("trace", [trace.traceId, "compare", other]));
  return (
    <span className="wl-compare">
      <button type="button" className="wl-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <GitCompare aria-hidden="true" /> Compare
      </button>
      {open && (
        <div className="wl-menu wl-compare-menu">
          <form onSubmit={(e) => (e.preventDefault(), TRACE_ID.test(id.trim()) && go(id.trim()))}>
            <input className="wl-compare-input" value={id} onChange={(e) => setId(e.target.value)} placeholder="Paste a trace id" aria-label="Trace id to compare with" />
          </form>
          <SameRequests trace={trace} onPick={go} />
        </div>
      )}
    </span>
  );
}
