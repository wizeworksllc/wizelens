import { describe, expect, it } from "vitest";
import { SeriesStates } from "./series-states.js";

const state = (lastMs: number, lastValue: number | null = 1) => ({ lastMs, lastValue, lastHist: null });

describe("kept series states", () => {
  it("answers what was written, and undefined for what must be read", () => {
    const s = new SeriesStates();
    s.set("p", "prod", "k", state(5), 0);
    expect(s.get("p", "prod", "k", 1)).toEqual(state(5));
    expect(s.get("p", "dev", "k", 1)).toBeUndefined();
    expect(s.get("q", "prod", "k", 1)).toBeUndefined();
  });

  it("keeps a state with no value as none, as the table reads it back", () => {
    const s = new SeriesStates();
    s.set("p", "", "k", state(5, null), 0);
    expect(s.get("p", "", "k", 1)).toBeNull();
  });

  it("reads again after the time to live, and drops the oldest when full", () => {
    const s = new SeriesStates(2, 100);
    s.set("p", "", "a", state(1), 0);
    s.set("p", "", "b", state(2), 10);
    s.set("p", "", "a", state(3), 20);
    s.set("p", "", "c", state(4), 30);
    expect(s.get("p", "", "b", 40)).toBeUndefined();
    expect(s.get("p", "", "a", 40)).toEqual(state(3));
    expect(s.get("p", "", "a", 200)).toBeUndefined();
  });

  it("forgets a cleared project only", () => {
    const s = new SeriesStates();
    s.set("p", "", "k", state(1), 0);
    s.set("p2", "", "k", state(1), 0);
    s.dropProject("p");
    expect(s.get("p", "", "k", 1)).toBeUndefined();
    expect(s.get("p2", "", "k", 1)).toEqual(state(1));
  });
});
