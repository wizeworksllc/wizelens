// An alert's notice on phones and tablets (and the watches paired with them).
import type { AlertRule } from "@wizeworks/lens-core/internal";
import type { Notice } from "@wizeworks/lens-hub/internal";
import type { CloudApp } from "../app.js";
import { devicesFor, forgetToken, type PushDevice } from "../repo/push.js";
import type { PushNote } from "./apns.js";

/** An alert nobody could see for this long is old news. */
const KEEP_MS = 4 * 60 * 60_000;
/** Apple takes 4 KB; a lock screen shows far less. */
const BODY_MAX = 500;
const WORDS = { fired: "Alert", remind: "Still firing", resolved: "Resolved", test: "Test" } as const;

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** What the device shows, and the ids the app needs to open the rule or acknowledge it. */
export function alertNote(rule: Pick<AlertRule, "id" | "projectId">, orgId: string, n: Pick<Notice, "state" | "rule" | "project" | "message">): PushNote {
  const firing = n.state === "fired" || n.state === "remind";
  return {
    collapseId: rule.id,
    expiresMs: KEEP_MS,
    payload: {
      aps: {
        alert: { title: cut(`${WORDS[n.state]}: ${n.rule}`, 120), subtitle: cut(n.project, 120), body: cut(n.message, BODY_MAX) },
        sound: "default",
        "thread-id": rule.projectId,
        // Only a firing alert offers Acknowledge and Mute.
        ...(firing ? { category: "ALERT_FIRING", "interruption-level": "time-sensitive" } : {}),
      },
      wizelens: { orgId, projectId: rule.projectId, ruleId: rule.id, state: n.state },
    },
  };
}

/** Send to every device, and forget the ones Apple says are gone. Returns how many took it. */
export async function sendToDevices(app: CloudApp, devices: readonly PushDevice[], note: PushNote): Promise<number> {
  const push = app.push;
  if (!push) return 0;
  const results = await Promise.all(
    devices.map(async (d) => {
      const outcome = await push.send(d, note);
      if (outcome === "gone") await forgetToken(app.db, d.token);
      return outcome;
    }),
  );
  return results.filter((r) => r === "sent").length;
}

/** Push one notice to the people of its project. Returns words for the event's delivery line; empty when there is nobody to tell. */
export async function pushAlert(app: CloudApp, rule: AlertRule, n: Notice): Promise<string> {
  // A rule's test checks its channels; the app has a test of its own.
  if (!app.push || n.state === "test") return "";
  try {
    const devices = await devicesFor(app.db, rule.projectId);
    if (!devices.length) return "";
    const [p] = await app.db.query<{ org_id: string }>("SELECT org_id FROM projects WHERE id = $1", [rule.projectId]);
    const sent = await sendToDevices(app, devices, alertNote(rule, p?.org_id ?? "", n));
    return `app: sent to ${sent} of ${devices.length} device${devices.length === 1 ? "" : "s"}`;
  } catch (err) {
    console.error(`[wizelens-cloud] could not push alert ${rule.id}:`, err);
    return "app: failed";
  }
}
