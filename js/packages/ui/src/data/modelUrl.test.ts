import { describe, expect, it } from "vitest";
import { modelUrl } from "./modelUrl";

describe("a page model's address", () => {
  it("stays the same when the view choices reach the address bar", () => {
    for (const project of ["p1", "all"]) {
      const scope = { project, org: "o1", env: "prod" };
      const before = modelUrl("problems", { service: "Web App" }, "24h", scope);
      expect(modelUrl("problems", { range: "24h", env: "prod", org: "o1", project, service: "Web App" }, "24h", scope)).toBe(before);
    }
  });

  it("names the organization only for all of its projects", () => {
    expect(modelUrl("overview", {}, "1h", { project: "p1", org: "o1", env: "" })).toBe("./api/models/overview?project=p1&range=1h");
    expect(modelUrl("overview", {}, "1h", { project: "all", org: "o1", env: "" })).toBe("./api/models/overview?org=o1&project=all&range=1h");
  });

  it("changes with a filter", () => {
    const scope = { project: "p1", org: "o1", env: "" };
    expect(modelUrl("problems", { problem: "x" }, "24h", scope)).not.toBe(modelUrl("problems", {}, "24h", scope));
  });
});
