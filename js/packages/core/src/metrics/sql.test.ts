import { describe, expect, it } from "vitest";
import { planTotals } from "../scale/window.js";
import { metricTotalsSql } from "./sql.js";

const NOW = Date.UTC(2026, 11, 21, 12);
const W = { from: NOW - 3_600_000, to: NOW };

describe("metric totals SQL", () => {
  it("joins only the scope's live series, never the whole series table", () => {
    const q = metricTotalsSql("ch", { org: "o", projects: ["p"], env: "production", names: ["cpu"], service: "api" }, planTotals(W, NOW, Infinity))!;
    const right = q.sql.slice(q.sql.indexOf("JOIN ("));
    expect(right).toMatch(/^JOIN \(SELECT project_id, env, series_key, .* FROM metric_series_t WHERE org_id = /);
    expect(right).toContain("name IN {");
    expect(right).toContain("service = {");
    expect(right).toContain("(last_ms >= {");
    expect(q.sql).not.toMatch(/JOIN metric_series s/);
  });

  it("keeps placeholders in text order for SQLite", () => {
    const q = metricTotalsSql("sqlite", { projects: ["p"], service: "api" }, planTotals(W, NOW, Infinity))!;
    expect(q.sql.split("?").length - 1).toBe(q.args.length);
    expect(q.args.at(-1)).toBeLessThanOrEqual(W.from);
  });
});
