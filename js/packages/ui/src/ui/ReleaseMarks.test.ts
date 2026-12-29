import { describe, expect, it } from "vitest";
import { placeLabels, shortVersion } from "./ReleaseMarks";

describe("release labels", () => {
  it("shortens commit ids and long names, and leaves versions alone", () => {
    expect(shortVersion("19347d872269f839eaad9cc8665fc10ab6b14e21")).toBe("19347d8");
    expect(shortVersion("checkout-service-2026-12-22")).toBe("checkout-servic…");
    expect(shortVersion("1.4.2")).toBe("1.4.2");
  });

  it("puts a label left of its line near the edge, and leaves it out when neither side has room", () => {
    const text = "19347d8";
    expect(placeLabels([{ x: 100, text }], 0, 400)).toEqual([{ x: 104, anchor: "start" }]);
    expect(placeLabels([{ x: 390, text }], 0, 400)).toEqual([{ x: 386, anchor: "end" }]);
    expect(placeLabels([{ x: 340, text }, { x: 395, text }], 0, 400)).toEqual([{ x: 344, anchor: "start" }, null]);
  });
});
