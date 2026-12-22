import { describe, expect, it } from "vitest";
import { emptyAgg } from "../scale/agg.js";
import { emptyResults } from "../scale/needs.js";
import { exampleRows } from "./read.js";

describe("exampleRows", () => {
  it("leaves out a row whose example is missing, so a page never fails on it", () => {
    const d = emptyResults();
    d.groups.g = { rows: [{ key: "a", agg: { ...emptyAgg(), top: { kind: "slow-query" } } }, { key: "b", agg: emptyAgg() }], total: 2 };
    expect(exampleRows(d, "g").map((r) => r.key)).toEqual(["a"]);
  });
});
