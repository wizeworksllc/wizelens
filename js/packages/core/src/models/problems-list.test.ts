import { describe, expect, it } from "vitest";
import type { Problem } from "../anomaly/problems.js";
import { problemRows } from "./problems-list.js";

const problem = (i: number): Problem => ({
  id: `p${i}`, title: `Traffic above normal on s${i}`, metric: "requests", metrics: ["requests"], startMs: i * 1000, endMs: i * 1000 + (40 - i), ongoing: i % 2 === 0,
  worst: { metric: "requests", name: `s${i}`, endpoint: null, peak: { value: i, normal: 1, upper: 2, above: true } },
  services: [{ row: `api:s${i}`, name: `s${i}`, kind: "api" }], anomalies: [], anomalyCount: i, cause: null, causes: [],
});
const all = Array.from({ length: 40 }, (_, i) => problem(i));
const ids = (params: Record<string, string>) => problemRows(all, params).problems.map((p) => p.id);

describe("the problems table", () => {
  it("shows 15 in the order found, and says how many match", () => {
    const { problems, paging } = problemRows(all, {});
    expect(problems.map((p) => p.id)).toEqual(all.slice(0, 15).map((p) => p.id));
    expect(paging).toEqual({ key: "", total: 40, page: 1, size: 15, sort: null });
  });

  it("sorts every match before it pages", () => {
    expect(ids({ sort: "-anomalies", size: "5" })).toEqual(["p39", "p38", "p37", "p36", "p35"]);
    expect(ids({ sort: "lasted", size: "5", page: "2" })).toEqual(["p34", "p33", "p32", "p31", "p30"]);
    expect(ids({ sort: "-peak", size: "5", status: "ongoing" })).toEqual(["p38", "p36", "p34", "p32", "p30"]);
  });

  it("shows the last page for a page past the end", () => {
    expect(problemRows(all, { page: "99" }).paging.page).toBe(3);
  });
});
