import { afterAll, describe, expect, it } from "vitest";
import { SCENARIO_NOW, scenarioTraces } from "../../core/src/testing/scenario.js";
import { chClient } from "./telemetry/ch/http.js";
import { SettleQueue } from "./telemetry/ch/queue.js";
import { CH_LIMIT, CH_URL, type ChTest, chSettle, chTest, chWrite } from "./test/ch.js";

const opened: ChTest[] = [];
afterAll(async () => {
  for (const t of opened) await t.store.close();
  await Promise.all(opened.map((t) => t.drop()));
});

/** How many traces a web pod would say are waiting: it reads the list from ClickHouse. */
async function waiting(t: ChTest, now: number): Promise<number> {
  const q = new SettleQueue();
  await q.resync(chClient({ url: t.url }), now);
  return q.size;
}

describe.skipIf(!CH_URL)("ClickHouse settle with writes out of order", () => {
  it("leaves nothing waiting when an older write finishes last, before or after a settle", async () => {
    const trace = scenarioTraces().find((tr) => tr.spans.length > 0)!;
    for (const settleBetween of [false, true]) {
      const t = await chTest();
      opened.push(t);
      await chWrite(t, [trace], SCENARIO_NOW + 8);
      if (settleBetween) await chSettle(t);
      await chWrite(t, [trace], SCENARIO_NOW);
      expect(await waiting(t, SCENARIO_NOW)).toBe(settleBetween ? 0 : 1);
      await chSettle(t, SCENARIO_NOW + 20_000);
      expect(await waiting(t, SCENARIO_NOW)).toBe(0);
    }
  }, CH_LIMIT);
});
