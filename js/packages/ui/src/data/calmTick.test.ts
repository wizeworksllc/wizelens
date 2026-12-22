import { describe, expect, it } from "vitest";
import { restMs } from "./calmTick";

describe("rest after a load", () => {
  it("grows with the load, up to two minutes", () => {
    expect([restMs(100), restMs(4000), restMs(60_000)]).toEqual([1000, 40_000, 120_000]);
  });
});
