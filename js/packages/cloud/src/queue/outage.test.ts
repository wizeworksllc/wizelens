import { describe, expect, it } from "vitest";
import { isOutage } from "./outage.js";

const withCode = (message: string, code: string) => Object.assign(new Error(message), { code });

describe("outage or bad batch", () => {
  it("waits when the store did not answer or was not ready", () => {
    expect(isOutage(new TypeError("fetch failed", { cause: withCode("connect ECONNREFUSED", "ECONNREFUSED") }))).toBe(true);
    expect(isOutage(new Error("ClickHouse did not answer in 30000 ms"))).toBe(true);
    expect(isOutage(new Error("ClickHouse 500: Code: 231. DB::Exception: Suspiciously many broken parts"))).toBe(true);
    expect(isOutage(new Error("ClickHouse 503: Service Unavailable"))).toBe(true);
    expect(isOutage(withCode("terminating connection due to administrator command", "57P01"))).toBe(true);
    expect(isOutage(withCode("could not connect", "08006"))).toBe(true);
  });

  it("gives up a batch the store refused", () => {
    expect(isOutage(new Error("ClickHouse 400: Code: 27. Cannot parse input"))).toBe(false);
    expect(isOutage(withCode("value too long for type", "22001"))).toBe(false);
    expect(isOutage(new Error("bad row"))).toBe(false);
    expect(isOutage(undefined)).toBe(false);
  });
});
