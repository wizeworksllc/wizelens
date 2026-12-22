import { useMemo } from "react";
import { Bell, BellRing, Lightbulb, ShieldAlert, TriangleAlert } from "lucide-react";
import { BELL_NOTES, type BellModel, type BellNote } from "@wizeworks/lens-core/internal";
import { useHost } from "../data/host";
import { useSeenPref } from "../data/prefs";
import { useApi } from "../data/useApi";
import { type AlertsData, useAlertsApi } from "../pages/alerts/alertTypes";
import { alertHref } from "../routes";
import { fmtAgo } from "../format";
import { traceHref } from "../routes";
import { Menu } from "./Menu";

interface Note {
  key: string;
  kind: "error" | "insight" | "security" | "alert";
  title: string;
  detail: string;
  timeMs: number;
  count: number;
  href: string;
}

const DAY_MS = 24 * 60 * 60_000;

const TAB: Record<BellNote["kind"], string> = { error: "", insight: "insights", security: "security" };

const noteOf = (n: BellNote): Note => ({ ...n, href: traceHref(n.traceId, TAB[n.kind] || undefined) });

/** Alerts that fired in the last day, on hosts that run alert rules. */
function useAlertNotes(now: number): Note[] {
  const on = useHost().has("alerts");
  const api = useAlertsApi();
  const { data } = useApi<AlertsData>(on && api.ready ? api.url() : null);
  return useMemo(
    () =>
      (data?.events ?? [])
        .filter((e) => (e.kind === "fired" || e.kind === "remind") && e.timeMs >= now - DAY_MS)
        .map((e): Note => ({ key: `a|${e.id}`, kind: "alert", title: `${e.kind === "remind" ? "Still firing" : "Alert"}: ${e.ruleName}`, detail: e.message, timeMs: e.timeMs, count: 1, href: alertHref(e.ruleId, e.projectId) })),
    [data, now],
  );
}

const ICON = { error: TriangleAlert, insight: Lightbulb, security: ShieldAlert, alert: BellRing };

function NoteItem({ note, unread, now }: { note: Note; unread: boolean; now: number }) {
  const Icon = ICON[note.kind];
  return (
    <a className="wl-menu-item wl-note" href={note.href}>
      <Icon size={18} color={note.kind === "insight" ? "var(--wl-amber)" : "var(--wl-red)"} aria-hidden="true" />
      <span className="wl-truncate">
        <strong className={unread ? undefined : "wl-muted"}>{note.title}</strong>
        <span className="wl-muted wl-small wl-truncate" style={{ display: "block" }}>
          {note.count > 1 ? `${note.count}× · ` : ""}
          {note.detail}
        </span>
      </span>
      <span className="wl-muted wl-small">{fmtAgo(note.timeMs, now)}</span>
    </a>
  );
}

export function Notifications({ bell, now }: { bell: BellModel | null; now: number }) {
  const [seen, setSeen] = useSeenPref();
  const alerts = useAlertNotes(now);
  const notes = useMemo(() => [...alerts, ...(bell?.notes ?? []).map(noteOf)].sort((a, b) => b.timeMs - a.timeMs).slice(0, BELL_NOTES), [alerts, bell]);
  const unread = notes.filter((n) => n.timeMs > Number(seen)).length;
  const label = (
    <>
      <Bell size={20} aria-hidden="true" />
      {unread > 0 && <span className="wl-ping" />}
    </>
  );
  return (
    <Menu label={label} title={unread ? `${unread} new notifications` : "Notifications"} buttonClass="wl-icon-btn" onOpen={() => setTimeout(() => setSeen(String(Date.now())), 1500)}>
      {() => (
        <div style={{ width: 380 }}>
          <div className="wl-menu-head">Last 24 hours</div>
          {notes.length === 0 && <div className="wl-menu-note">No errors or insights. All quiet.</div>}
          {notes.map((n) => (
            <NoteItem key={n.key} note={n} unread={n.timeMs > Number(seen)} now={now} />
          ))}
        </div>
      )}
    </Menu>
  );
}

