import { describe, expect, it } from "vitest";
import { reloadGate } from "./reloadGate";

/** A gate on a clock the test moves by hand. */
function setup() {
  const s = { now: 0, hidden: false, reloads: [] as number[], timers: [] as { at: number; fn: () => void }[] };
  const gate = reloadGate({ now: () => s.now, hidden: () => s.hidden, later: (fn, ms) => s.timers.push({ at: s.now + ms, fn }), reload: () => s.reloads.push(s.now) }, 10_000);
  const advance = (to: number) => {
    s.now = to;
    for (const t of s.timers.filter((x) => x.at <= to)) (s.timers.splice(s.timers.indexOf(t), 1), t.fn());
  };
  return { s, gate, advance };
}

describe("reloads on new data", () => {
  it("reloads at once, then at most once per 10 s however often data comes", () => {
    const { s, gate, advance } = setup();
    gate.data();
    for (let t = 2000; t <= 30_000; t += 2000) (advance(t), gate.data());
    advance(40_000);
    // Data at 30 s came just after that reload, so it gets one more.
    expect(s.reloads).toEqual([0, 10_000, 20_000, 30_000, 40_000]);
  });

  it("reloads at once when the last reload is older than the wait", () => {
    const { s, gate, advance } = setup();
    gate.data();
    advance(25_000);
    gate.data();
    expect(s.reloads).toEqual([0, 25_000]);
  });

  it("does not reload a hidden tab, and reloads once when it is shown again", () => {
    const { s, gate, advance } = setup();
    s.hidden = true;
    gate.data();
    advance(5000);
    gate.data();
    expect(s.reloads).toEqual([]);
    s.hidden = false;
    gate.shown();
    gate.shown();
    expect(s.reloads).toEqual([5000]);
  });

  it("holds a waiting reload when the tab is hidden before it fires", () => {
    const { s, gate, advance } = setup();
    gate.data();
    advance(2000);
    gate.data();
    s.hidden = true;
    advance(10_000);
    expect(s.reloads).toEqual([0]);
    s.hidden = false;
    advance(12_000);
    gate.shown();
    expect(s.reloads).toEqual([0, 12_000]);
  });
});
