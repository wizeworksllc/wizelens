import { describe, expect, it } from "vitest";
import type { ServiceRow } from "../stats/services.js";
import { serviceListOf } from "./services-list.js";

const row = (name: string, o: Partial<ServiceRow> = {}): ServiceRow => ({ key: `api:${name}`, name, kind: "api", status: "healthy", requests: 1, errors: 0, errorRate: 0, avgMs: 1, p95Ms: 2, detail: null, ...o });
const rows = [
  row("shop", { requests: 50, status: "unhealthy", errorRate: 9 }),
  row("admin", { requests: 70 }),
  row("orders db", { kind: "database", detail: "postgresql", requests: 90, p95Ms: null }),
];
const names = (p: Record<string, string>) => serviceListOf(rows, p).list.map((r) => r.name);

describe("services table", () => {
  it("shows the busiest first, and sorts by any column", () => {
    expect(names({})).toEqual(["orders db", "admin", "shop"]);
    expect(names({ sort: "name" })).toEqual(["admin", "orders db", "shop"]);
    expect(names({ sort: "-status" })[0]).toBe("shop");
    expect(names({ sort: "p95" })[0]).toBe("orders db");
  });

  it("filters by text, kind, and status, then pages", () => {
    expect(names({ q: "POSTGRES" })).toEqual(["orders db"]);
    expect(names({ kind: "api", status: "healthy" })).toEqual(["admin"]);
    const many = Array.from({ length: 12 }, (_, i) => row(`s${i}`, { requests: 100 - i }));
    const last = serviceListOf(many, { size: "5", page: "3" });
    expect(last.list.map((r) => r.name)).toEqual(["s10", "s11"]);
    expect(last.paging).toMatchObject({ total: 12, page: 3, size: 5 });
  });
});
