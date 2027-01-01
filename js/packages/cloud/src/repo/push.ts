import type { Queryable } from "../db/db.js";
import { VISIBLE_TO_MEMBER } from "./project-roles.js";

export interface PushDevice {
  /** Apple's address for the app on this device. */
  token: string;
  /** True for builds run from Xcode: Apple serves those from another host. */
  sandbox: boolean;
}

/** Keep this session's device. A token moves with its device: the newest sign-in on it wins. */
export async function saveDevice(q: Queryable, userId: string, sessionId: string, d: PushDevice, now: number): Promise<void> {
  await q.query("DELETE FROM push_devices WHERE token = $1 OR session_id = $2", [d.token, sessionId]);
  await q.query(
    `INSERT INTO push_devices (token, session_id, user_id, sandbox, created_ms) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (token) DO UPDATE SET session_id = $2, user_id = $3, sandbox = $4, created_ms = $5`,
    [d.token, sessionId, userId, d.sandbox, now],
  );
}

export async function forgetSessionDevice(q: Queryable, sessionId: string): Promise<void> {
  await q.query("DELETE FROM push_devices WHERE session_id = $1", [sessionId]);
}

/** Apple says the app is gone from this device. */
export async function forgetToken(q: Queryable, token: string): Promise<void> {
  await q.query("DELETE FROM push_devices WHERE token = $1", [token]);
}

export const sessionDevice = async (q: Queryable, sessionId: string): Promise<PushDevice | undefined> =>
  (await q.query<PushDevice>("SELECT token, sandbox FROM push_devices WHERE session_id = $1", [sessionId]))[0];

/** Devices that get a project's alerts: of people who may see the project now, did not turn it off, and are still signed in there. */
export const devicesFor = (q: Queryable, projectId: string): Promise<PushDevice[]> =>
  q.query<PushDevice>(
    `SELECT d.token, d.sandbox FROM push_devices d JOIN sessions s ON s.id = d.session_id AND s.expires_at > now()
     JOIN projects p ON p.id = $1 JOIN members m ON m.org_id = p.org_id AND m.user_id = d.user_id
     WHERE ${VISIBLE_TO_MEMBER} AND NOT EXISTS (SELECT 1 FROM push_off o WHERE o.user_id = d.user_id AND o.project_id = p.id)`,
    [projectId],
  );

export interface PushProject {
  projectId: string;
  project: string;
  orgId: string;
  org: string;
  /** Whether this person's devices get its alerts. */
  on: boolean;
}

/** Every project a person can see, and whether its alerts reach their devices. */
export const pushProjects = (q: Queryable, userId: string): Promise<PushProject[]> =>
  q.query<PushProject>(
    `SELECT p.id AS "projectId", p.name AS project, o.id AS "orgId", o.name AS org,
       NOT EXISTS (SELECT 1 FROM push_off x WHERE x.user_id = m.user_id AND x.project_id = p.id) AS "on"
     FROM members m JOIN orgs o ON o.id = m.org_id JOIN projects p ON p.org_id = o.id
     WHERE m.user_id = $1 AND ${VISIBLE_TO_MEMBER} ORDER BY o.name, p.name`,
    [userId],
  );

export async function setProjectPush(q: Queryable, userId: string, projectId: string, on: boolean): Promise<void> {
  if (on) await q.query("DELETE FROM push_off WHERE user_id = $1 AND project_id = $2", [userId, projectId]);
  else await q.query("INSERT INTO push_off (user_id, project_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, projectId]);
}
