import { Apns } from "./apns.js";

/** Alert notices in the iPhone and iPad apps. All of key, key id, and team id, or none. */
export interface PushOptions {
  /** The text of an APNs .p8 key. */
  apnsKey?: string;
  apnsKeyId?: string;
  apnsTeamId?: string;
  /** The app's bundle id. Default com.wizelens.app; your own build of the app has its own. */
  apnsTopic?: string;
  /** Tests point it at a local server. */
  apnsUrl?: string;
}

export const pushOptionsOf = ({ apnsKey, apnsKeyId, apnsTeamId, apnsTopic, apnsUrl }: PushOptions): PushOptions => ({ apnsKey, apnsKeyId, apnsTeamId, apnsTopic, apnsUrl });

export const APP_BUNDLE_ID = "com.wizelens.app";

/** The sender, or null when this cloud has no APNs key. A partial setup stops the start, so it cannot fail in silence. */
export function openPush(o: PushOptions): Apns | null {
  const { apnsKey: key, apnsKeyId: keyId, apnsTeamId: teamId } = o;
  if (!key && !keyId && !teamId) return null;
  if (!key || !keyId || !teamId) throw new Error("App notices need all of WIZELENS_CLOUD_APNS_KEY, WIZELENS_CLOUD_APNS_KEY_ID, and WIZELENS_CLOUD_APNS_TEAM_ID.");
  return new Apns({ key, keyId, teamId, topic: o.apnsTopic ?? APP_BUNDLE_ID, url: o.apnsUrl });
}
