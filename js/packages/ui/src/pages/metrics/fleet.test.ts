import { describe, expect, it } from "vitest";
import type { RuntimeStat } from "@wizeworks/lens-core/internal";
import { chartedOf, columnsOf, firstBucket, groupOf, sortedServices, trimmed, viewOf } from "./fleet";

const stat = (key: string, last: number | null, unit = "1"): RuntimeStat => ({ key, label: key, metric: `m.${key}`, unit, last, lastText: String(last), spark: [last, last] });
const row = (service: string, ...stats: RuntimeStat[]) => ({ service, stats });

describe("the services table", () => {
  it("has one column per metric that is sent, in the usual order", () => {
    const cols = columnsOf([row("a", stat("gc", 1, "s")), row("b", stat("cpu", 0.1), stat("gc", 2, "s"))]);
    expect(cols.map((c) => c.key)).toEqual(["cpu", "gc"]);
    expect(cols[0]!.cells.has("a")).toBe(false);
  });

  it("compares the same measure in other units, and leaves out another measure", () => {
    const gc = columnsOf([row("node", stat("gc", 0.01, "s")), row("java", stat("gc", 20, "ms")), row("dotnet", stat("gc", 0.5, "s/s"))])[0]!;
    expect(gc.lead).toBe("java");
    expect(gc.cells.get("java")!.value).toBeCloseTo(0.02);
    expect(gc.cells.get("dotnet")).toMatchObject({ value: null, values: [], stat: { lastText: "0.5" } });
  });

  it("shades a column only when one service is far above the usual", () => {
    const of = (...v: number[]) => columnsOf(v.map((n, i) => row(`s${i}`, stat("cpu", n))))[0]!.uneven;
    expect(of(20, 21, 22)).toBe(false);
    expect(of(1, 1, 9)).toBe(true);
    expect(of(0, 0, 0)).toBe(false);
  });

  it("starts at the first bucket with data and keeps at least two", () => {
    const at = (...spark: (number | null)[]) => row("a", { ...stat("cpu", 1), spark });
    expect(firstBucket([at(null, null, 1, 2), at(null, 5, 1, 2)])).toBe(1);
    expect(firstBucket([at(null, null, null, 2)])).toBe(2);
    expect(firstBucket([at(null, null)])).toBe(0);
    expect(trimmed([at(null, 5, 6)], 1)[0]!.stats[0]!.spark).toEqual([5, 6]);
  });

  it("marks a column that few services send", () => {
    const cols = columnsOf(["a", "b", "c", "d", "e"].map((s) => row(s, stat("cpu", 1), ...(s === "a" ? [stat("requests", 1, "s")] : []))));
    expect(cols.map((c) => c.few)).toEqual([false, true]);
  });
});

describe("the order and the halves of the page", () => {
  it("sorts both ways and keeps services without a value last", () => {
    const cols = columnsOf([row("a", stat("cpu", 1)), row("b", stat("cpu", null)), row("c", stat("cpu", 3))]);
    const names = ["a", "b", "c", "d"];
    expect(sortedServices(names, cols, { key: "cpu", desc: true })).toEqual(["c", "a", "b", "d"]);
    expect(sortedServices(names, cols, { key: "cpu", desc: false })).toEqual(["a", "c", "b", "d"]);
    expect(sortedServices(names, cols, { key: "service", desc: true })).toEqual(["d", "c", "b", "a"]);
  });

  it("charts what most services send, the heap last", () => {
    const all = ["cpu", "memory", "heap", "loop", "gc"].map((k) => stat(k, 1));
    const cols = columnsOf([row("a", ...all, stat("requests", 1, "s")), row("b", ...all)]);
    expect(chartedOf(cols).map((c) => c.key)).toEqual(["cpu", "memory", "loop", "gc"]);
    expect(chartedOf(columnsOf([row("a", stat("cpu", 1), stat("heap", 1))])).map((c) => c.key)).toEqual(["cpu", "heap"]);
  });

  it("opens the metric of a link, and the services without one", () => {
    expect(viewOf("process.cpu.utilization", 3)).toBe("metrics");
    expect(viewOf(undefined, 3)).toBe("services");
    expect(viewOf(undefined, 0)).toBe("metrics");
  });

  it("lists cluster metrics apart from the app's own", () => {
    expect(groupOf({ name: "k8s.pod.cpu.usage", area: "custom" })).toBe("kubernetes");
    expect(groupOf({ name: "shop.orders", area: "custom" })).toBe("custom");
  });
});
