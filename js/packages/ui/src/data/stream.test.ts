import { describe, expect, it } from "vitest";
import { keepOpen, RETRY_MAX_MS, RETRY_MIN_MS } from "./stream";

/** A stand-in EventSource the test fires by hand. */
class FakeSource {
  readyState = 0;
  closed = false;
  private handlers: Record<string, (() => void)[]> = {};
  addEventListener(type: string, fn: () => void) {
    (this.handlers[type] ??= []).push(fn);
  }
  fire(type: string, readyState: number) {
    this.readyState = readyState;
    for (const fn of this.handlers[type] ?? []) fn();
  }
  close() {
    this.closed = true;
  }
}

function setup() {
  const sources: FakeSource[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const seen: string[] = [];
  const stream = keepOpen("./api/changes", { data: () => seen.push("data"), opened: (again) => seen.push(again ? "again" : "first") }, {
    open: () => (sources.push(new FakeSource()), sources.at(-1) as unknown as EventSource),
    later: (fn, ms) => timers.push({ fn, ms }),
  });
  return { stream, sources, timers, seen };
}

describe("an event stream that comes back", () => {
  it("opens a new stream after the browser gives up, waiting longer each time, and says it opened again", () => {
    const t = setup();
    t.sources[0]!.fire("open", 1);
    t.sources[0]!.fire("error", 2);
    expect(t.timers.map((x) => x.ms)).toEqual([RETRY_MIN_MS]);
    t.timers[0]!.fn();
    t.sources[1]!.fire("error", 2);
    expect(t.timers.map((x) => x.ms)).toEqual([RETRY_MIN_MS, RETRY_MIN_MS * 2]);
    t.timers[1]!.fn();
    t.sources[2]!.fire("open", 1);
    t.sources[2]!.fire("data", 1);
    expect(t.seen).toEqual(["first", "again", "data"]);
  });

  it("leaves a stream the browser is still retrying to the browser, and caps the wait", () => {
    const t = setup();
    t.sources[0]!.fire("error", 0);
    expect(t.timers).toEqual([]);
    for (let i = 0; i < 12; i++) {
      t.sources.at(-1)!.fire("error", 2);
      t.timers.at(-1)!.fn();
    }
    expect(Math.max(...t.timers.map((x) => x.ms))).toBe(RETRY_MAX_MS);
  });

  it("stays closed once closed", () => {
    const t = setup();
    t.sources[0]!.fire("error", 2);
    t.stream.close();
    t.timers[0]!.fn();
    expect(t.sources).toHaveLength(1);
    expect(t.sources[0]!.closed).toBe(true);
  });
});
