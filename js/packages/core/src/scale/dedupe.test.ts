import { describe, expect, it } from "vitest";
import { dedupeNeeds, withCopies } from "./dedupe.js";
import type { Need, NeedResults } from "./needs.js";

const group = (id: string, kind: string, extra: Record<string, unknown> = {}) => ({ type: "groups", id, kind, window: "cur", ...extra }) as unknown as Need;

describe("needs that ask the same thing", () => {
  it("run once, whatever their ids or key order, and every id gets the answer", () => {
    const needs = [group("routes.pv", "pv", { top: true, filter: { prefix: "a" } }), group("comp.pv", "pv", { filter: { prefix: "a" }, top: true }), group("ins", "ins")];
    const { unique, copies } = dedupeNeeds(needs);
    expect(unique.map((n) => n.id)).toEqual(["routes.pv", "ins"]);
    expect(copies).toEqual([{ from: "routes.pv", to: "comp.pv", bucket: "groups" }]);
    const rows = { rows: [], total: 0 };
    const r: NeedResults = { groups: { "routes.pv": rows, ins: rows }, series: {}, lists: {}, traces: {} } as unknown as NeedResults;
    expect(withCopies(r, copies).groups["comp.pv"]).toBe(rows);
  });

  it("keeps needs that differ in anything but their id", () => {
    const { unique, copies } = dedupeNeeds([group("a", "pv"), group("b", "pv", { window: "prev" }), group("c", "pv.route")]);
    expect(unique).toHaveLength(3);
    expect(copies).toEqual([]);
  });
});
