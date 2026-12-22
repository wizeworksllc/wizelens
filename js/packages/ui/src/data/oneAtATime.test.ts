import { describe, expect, it } from "vitest";
import { oneAtATime } from "./oneAtATime";

/** A loader whose answers the test gives by hand. */
function setup() {
  const asked: { url: string; ok: (v: string) => void; no: (e: Error) => void }[] = [];
  const shown: string[] = [];
  const loader = oneAtATime<string>({
    load: (url) => new Promise((ok, no) => asked.push({ url, ok, no })),
    loaded: (url, data) => shown.push(`${url}:${data}`),
    failed: (url, error) => shown.push(`${url}!${error}`),
  });
  return { asked, shown, loader, settle: () => new Promise((r) => setTimeout(r)) };
}

describe("loading again on a timer", () => {
  it("shows an answer that is slower than the timer, and asks once until it is here", async () => {
    const { asked, shown, loader, settle } = setup();
    for (let tick = 0; tick < 3; tick++) (loader.stop(), loader.ask("day"));
    expect(asked).toHaveLength(1);
    asked[0]!.ok("1");
    await settle();
    expect(shown).toEqual(["day:1"]);
    loader.ask("day");
    expect(asked).toHaveLength(2);
  });

  it("drops the answer of an address that nobody wants now", async () => {
    const { asked, shown, loader, settle } = setup();
    loader.ask("day");
    loader.ask("hour");
    asked[1]!.ok("2");
    asked[0]!.ok("1");
    await settle();
    expect(shown).toEqual(["hour:2"]);
    loader.ask("week");
    loader.stop();
    asked[2]!.ok("3");
    await settle();
    expect(shown).toEqual(["hour:2"]);
  });

  it("says what failed, and asks again at the next tick", async () => {
    const { asked, shown, loader, settle } = setup();
    loader.ask("day");
    asked[0]!.no(new Error("down"));
    await settle();
    expect(shown).toEqual(["day!down"]);
    loader.ask("day");
    expect(asked).toHaveLength(2);
  });
});
