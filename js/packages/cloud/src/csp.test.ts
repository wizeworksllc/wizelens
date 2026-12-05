import { afterEach, describe, expect, it, vi } from "vitest";
import { firstInHour, violationsOf } from "./http/csp.js";
import type { Cloud } from "./server.js";
import { startCloud } from "./test/cloud.js";

let cloud: Cloud | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await cloud?.close();
  cloud = undefined;
});

const legacy = (blocked: string) => JSON.stringify({ "csp-report": { "document-uri": "https://app.wizelens.com/_wizelens/?token=abc", "violated-directive": "style-src-elem", "effective-directive": "style-src-elem", "blocked-uri": blocked, "source-file": "https://app.wizelens.com/_wizelens/assets/index.js", "line-number": 12 } });

describe("the dashboard's content security policy", () => {
  it("reads both report formats and keeps no query strings", () => {
    expect(violationsOf(legacy("https://evil.example/x.css?k=secret"))).toEqual([
      { directive: "style-src-elem", blocked: "https://evil.example/x.css", page: "https://app.wizelens.com/_wizelens/", source: "https://app.wizelens.com/_wizelens/assets/index.js:12" },
    ]);
    const api = JSON.stringify([
      { type: "csp-violation", url: "https://app.wizelens.com/_wizelens/", body: { documentURL: "https://app.wizelens.com/_wizelens/", effectiveDirective: "script-src-elem", blockedURL: "inline", disposition: "report" } },
      { type: "deprecation", body: {} },
    ]);
    expect(violationsOf(api)).toEqual([{ directive: "script-src-elem", blocked: "inline", page: "https://app.wizelens.com/_wizelens/", source: "" }]);
    expect(violationsOf("not json")).toEqual([]);
    expect(violationsOf('{"csp-report": {}}')).toEqual([]);
  });

  it("logs each violation shape once per hour", () => {
    const v = { directive: "img-src", blocked: "https://cdn.example/a.png", page: "", source: "" };
    expect(firstInHour(v, 1_000_000)).toBe(true);
    expect(firstInHour(v, 1_000_000 + 60_000)).toBe(false);
    expect(firstInHour(v, 1_000_000 + 3_600_001)).toBe(true);
  });

  it("sends the policy report-only on dashboard pages and takes reports without the dashboard header", async () => {
    let url: string;
    ({ cloud, url } = await startCloud());
    const page = await fetch(`${url}/_wizelens/`);
    const policy = page.headers.get("content-security-policy-report-only") ?? "";
    expect(policy).toContain("script-src 'self'");
    expect(policy).toContain("report-uri ");
    expect(page.headers.get("content-security-policy")).toBeNull();
    expect(page.headers.get("reporting-endpoints")).toMatch(/^csp=".*\/_wizelens\/api\/csp-report"$/);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const post = () => fetch(`${url}/_wizelens/api/csp-report`, { method: "POST", headers: { "Content-Type": "application/csp-report" }, body: legacy("https://other.example/y.css") });
    expect((await post()).status).toBe(204);
    expect((await post()).status).toBe(204);
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("CSP (report-only)"));
    expect(lines).toEqual(["[wizelens-cloud] CSP (report-only) would block style-src-elem https://other.example/y.css on https://app.wizelens.com/_wizelens/ from https://app.wizelens.com/_wizelens/assets/index.js:12"]);
  });
});
