import { beforeEach, describe, expect, it } from "vitest";
import { forgetVerified, verifiedClaims } from "./auth/verify-cache.js";

beforeEach(forgetVerified);

describe("checked access tokens", () => {
  it("checks a token once per 30 s, and again after", async () => {
    let checks = 0;
    const check = async () => (checks++, { sub: "u" });
    await verifiedClaims("wl_at_a", 0, check);
    await verifiedClaims("wl_at_a", 29_000, check);
    expect(checks).toBe(1);
    await verifiedClaims("wl_at_a", 30_000, check);
    expect(checks).toBe(2);
  });

  it("never keeps a token past its own expiry, and never keeps a refusal", async () => {
    let checks = 0;
    await verifiedClaims("wl_at_b", 0, async () => (checks++, { exp: 10 }));
    await verifiedClaims("wl_at_b", 10_000, async () => (checks++, { exp: 10 }));
    expect(checks).toBe(2);
    expect(await verifiedClaims("wl_at_c", 0, async () => null)).toBeNull();
    expect(await verifiedClaims("wl_at_c", 1, async () => ({ sub: "u" }))).toEqual({ sub: "u" });
  });
});
