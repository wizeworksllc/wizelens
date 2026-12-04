import { describe, expect, it } from "vitest";
import { settleScope } from "./scopeSettle";

const work = { id: "work", projects: [{ id: "a" }, { id: "b" }] };
const demo = { id: "demo", projects: [{ id: "shop" }] };
const orgs = [work, demo];

describe("settleScope", () => {
  it("keeps choices that agree", () => {
    expect(settleScope(orgs, { org: "work", project: "a" }, { org: "work", project: "a" })).toEqual({ org: "work", project: "a" });
    expect(settleScope(orgs, { org: "work", project: "all" }, { org: "work", project: "all" })).toEqual({ org: "work", project: "all" });
  });

  it("a stored project of another organization brings its organization (the Demo shop under WizeWorks)", () => {
    expect(settleScope(orgs, { org: "work", project: "shop" }, { org: "work", project: "shop" })).toEqual({ org: "demo", project: "shop" });
  });

  it("a new project brings its organization", () => {
    expect(settleScope(orgs, { org: "demo", project: "shop" }, { org: "demo", project: "a" })).toEqual({ org: "work", project: "a" });
  });

  it("a new organization brings its projects, not the old organization's project", () => {
    expect(settleScope(orgs, { org: "demo", project: "shop" }, { org: "work", project: "shop" })).toEqual({ org: "work", project: "all" });
    expect(settleScope(orgs, { org: "work", project: "a" }, { org: "demo", project: "a" })).toEqual({ org: "demo", project: "shop" });
  });

  it("both changed and disagree: the project wins", () => {
    expect(settleScope(orgs, { org: "x", project: "y" }, { org: "work", project: "shop" })).toEqual({ org: "demo", project: "shop" });
  });

  it("unknown ids fall back to the first organization", () => {
    expect(settleScope(orgs, { org: "", project: "" }, { org: "gone", project: "gone" })).toEqual({ org: "work", project: "all" });
    expect(settleScope(orgs, { org: "", project: "" }, { org: "", project: "" })).toEqual({ org: "work", project: "all" });
  });

  it("all projects of an organization with none falls back to its default", () => {
    const empty = { id: "empty", projects: [] };
    expect(settleScope([empty, work], { org: "empty", project: "all" }, { org: "empty", project: "all" })).toEqual({ org: "empty", project: "all" });
  });

  it("no organizations: nothing to settle", () => {
    expect(settleScope([], { org: "", project: "" }, { org: "a", project: "b" })).toEqual({ org: "a", project: "b" });
  });
});
