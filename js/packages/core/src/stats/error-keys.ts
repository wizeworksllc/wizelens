// Error group keys: exceptions by message shape; HTTP status failures by status and endpoint, with an alias to their old shared key.
import { issueId, type IssueState, type IssueStates } from "../issues.js";

const WORD = /[A-Za-z0-9#]+/g;
const DIGIT_RUNS = /[0-9#]+/g;

/** A word with 3 or more digit runs ("3b41cfc74bcsm85a91") is an id; utf8, v1beta1, and sha256 are not. "#" counts as a digit, so a shaped key reshapes the same. */
export const idWords = (text: string): string => text.replace(WORD, (w) => ((w.match(DIGIT_RUNS)?.length ?? 0) >= 3 ? "{id}" : w));

/** Message with ids and numbers replaced, so the same error with other values groups together. */
export function messageShape(message: string): string {
  const hex = message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "{id}")
    .replace(/\b[0-9a-f]{16,}\b/gi, "{id}");
  return idWords(hex).replace(/\d+/g, "#").trim();
}

/** Service, type, and message shape; a browser error's group frame splits errors with the same message thrown in other places. */
export const errorKeyOf = (service: string, type: string, message: string, frame: string | null): string =>
  `${service}|${type}|${messageShape(message)}${frame ? `|${frame}` : ""}`;

/** An HTTP status failure with no exception: one group per status and endpoint, so 503s on many routes do not merge. */
export const httpErrorKeyOf = (service: string, status: number, endpoint: string): string => `${service}|HttpError|${status}|${endpoint}`;

/** The status in an "HTTP 503" status message, or null. */
export function httpStatusOf(message: string | null | undefined): number | null {
  const m = /^HTTP (\d{3})\b/.exec(message ?? "");
  return m ? Number(m[1]) : null;
}

/** The key one HTTP status group had before it was split by status and endpoint ("svc|HttpError|HTTP #"), or null. */
export function legacyErrorKey(key: string): string | null {
  const parts = key.split("|");
  return parts.length >= 4 && parts[1] === "HttpError" && /^\d{3}$/.test(parts[2]!) ? `${parts[0]}|HttpError|HTTP #` : null;
}

const reshaped = new WeakMap<IssueStates, Map<string, IssueState>>();

/** States set before ids with letters stopped splitting groups, by the key their group has now; the latest one wins. */
function reshapedStates(issues: IssueStates): Map<string, IssueState> {
  let byKey = reshaped.get(issues);
  if (byKey) return byKey;
  byKey = new Map();
  for (const s of Object.values(issues)) {
    const key = s.kind === "error" ? idWords(s.key) : s.key;
    const prev = byKey.get(key);
    if (key !== s.key && (!prev || prev.updatedMs < s.updatedMs)) byKey.set(key, s);
  }
  reshaped.set(issues, byKey);
  return byKey;
}

/** An error group's state: its own, else one set on an older key of the same group (before ids reshaped, or the shared key it was split from). */
export function errorIssueState(issues: IssueStates, key: string): IssueState | undefined {
  const own = issues[issueId("error", key)] ?? reshapedStates(issues).get(key);
  if (own) return own;
  const legacy = legacyErrorKey(key);
  return legacy ? issues[issueId("error", legacy)] : undefined;
}
