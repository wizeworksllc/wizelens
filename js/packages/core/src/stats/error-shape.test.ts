import { describe, expect, it } from "vitest";
import { issueId, type IssueState } from "../issues.js";
import { issueKeys } from "../models/error-issues.js";
import type { NeedResults, PageContext } from "../scale/needs.js";
import { makeRequest } from "../testing/fixtures.js";
import { errorIssueState, errorKeyOf, messageShape } from "./error-keys.js";
import { errorEvents, errorGroups } from "./errors.js";

// Two real Gmail refusals from production: the same cause, with a new session id each time.
const gmail = (id: string) =>
  `Server terminates connection. response=421-4.7.0 Try again later, closing connection. (EHLO)\n421-4.7.0  For more information, go to\n421 4.7.0  https://support.google.com/a/answer/3221692 ${id} - gsmtp`;
const A = gmail("98e67ed59e1d1-3b41cfc74bcsm8501403a91.0");
const B = gmail("5a478bee46e88-385666e7f75sm4708932eec.4");

/** The shape before ids with letters counted: uuids, long hex, then digits. */
const oldShape = (m: string) =>
  m.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "{id}").replace(/\b[0-9a-f]{16,}\b/gi, "{id}").replace(/\d+/g, "#").trim();

const state = (key: string, updatedMs: number): IssueState => ({ kind: "error", key, status: "resolved", untilMs: null, resolvedMs: updatedMs, assignee: "ann", updatedMs });

describe("message shape", () => {
  it("groups one cause whose message carries a new mixed id each time", () => {
    expect(messageShape(A)).toBe(messageShape(B));
    expect(messageShape(A)).toContain("(EHLO)");
    expect(messageShape(A)).toContain("response=#-#.#.# Try again later");
    expect(messageShape(A)).toContain("answer/# {id}-{id}.# - gsmtp");
    const trace = (m: string) => makeRequest({ path: "/send", status: 500, error: { type: "ECONNECTION", message: m } });
    expect(errorGroups(errorEvents([trace(A), trace(B)]))).toHaveLength(1);
  });

  it("keeps words that only look a little like ids", () => {
    expect(messageShape("invalid utf8")).not.toBe(messageShape("invalid base64"));
    expect(messageShape("bad sha256 in v1beta1")).toBe("bad sha# in v#beta#");
    expect(messageShape("Order 1182 not found")).toBe(messageShape("Order 1190 not found"));
    expect(messageShape("order 42 for 1f2e3d4c-0000-4000-8000-123456789abc")).toBe("order # for {id}");
  });

  it("keeps different messages apart", () => {
    expect(messageShape(A)).not.toBe(messageShape(A.replace("Try again later", "Too many connections")));
    expect(messageShape("job a1b2c3 failed")).not.toBe(messageShape("job a1b2c3 timed out"));
  });
});

describe("states set on a key from before", () => {
  const oldKeyOf = (m: string) => `worker|ECONNECTION|${oldShape(m)}`;
  const oldKey = oldKeyOf(A);
  const newKey = errorKeyOf("worker", "ECONNECTION", B, null);

  it("finds the state of every old group under the one new key, the latest first", () => {
    expect(oldKey).not.toBe(newKey);
    expect(oldKeyOf(A)).not.toBe(oldKeyOf(B));
    const older = state(oldKeyOf(B), 1000);
    const latest = state(oldKey, 5000);
    const issues = { [issueId("error", older.key)]: older, [issueId("error", latest.key)]: latest };
    expect(errorIssueState(issues, newKey)).toBe(latest);
    const own = { ...state(newKey, 100), status: "ignored" as const };
    expect(errorIssueState({ ...issues, [issueId("error", newKey)]: own }, newKey)).toBe(own);
  });

  it("leaves groups whose key did not change alone", () => {
    const issues = { [issueId("error", "api|TypeError|boom #")]: state("api|TypeError|boom #", 1000) };
    expect(errorIssueState(issues, "api|TypeError|other #")).toBeUndefined();
  });

  it("carries the old state into lists and filters", () => {
    const issues = { [issueId("error", oldKey)]: state(oldKey, 5000) };
    const agg = { firstMs: 1000, lastMs: 4000 } as NeedResults["groups"][string]["rows"][number]["agg"];
    const d: NeedResults = { groups: { life: { rows: [{ key: newKey, agg }], total: 1 } }, series: {}, lists: {}, traces: {} };
    const ctx = { issues, now: 9000, window: { from: 0, to: 9000 } } as unknown as PageContext;
    expect(issueKeys(ctx, d, "unresolved", null).exclude).toContain(newKey);
    expect(issueKeys(ctx, d, "resolved", null).keys).toContain(newKey);
  });
});
