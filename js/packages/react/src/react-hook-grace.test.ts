import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { FiberLike } from "./fiber-stats.js";

function Card() {}

const fiber = (type: unknown, extra: Partial<FiberLike> = {}): FiberLike => ({
  tag: 0, type, child: null, sibling: null, alternate: null, memoizedProps: {}, memoizedState: null, flags: 1, actualDuration: 2, selfBaseDuration: 1, ...extra,
});

// One commit that rendered Card.
function commitOn(target: { __REACT_DEVTOOLS_GLOBAL_HOOK__?: unknown }): void {
  const current = fiber(null, { tag: 3, alternate: fiber(null, { tag: 3 }), child: fiber(Card) });
  (target.__REACT_DEVTOOLS_GLOBAL_HOOK__ as { onCommitFiberRoot(...a: unknown[]): void }).onCommitFiberRoot(1, { current });
}

// The hook keeps its state per module, so each test loads a fresh copy in a page that has loaded.
async function loadedPage() {
  vi.resetModules();
  vi.stubGlobal("document", { readyState: "complete" });
  vi.stubGlobal("addEventListener", () => {});
  const hook = await import("./react-hook.js");
  const target: Record<string, unknown> = {};
  hook.installReactHook(target);
  return { hook, target };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("keeps render stats in the first seconds, before the app starts a capture", async () => {
  const { hook, target } = await loadedPage();
  commitOn(target);
  const release = hook.holdReactStats();
  vi.advanceTimersByTime(60_000);
  commitOn(target);
  expect(hook.drainReactStats().commits).toBe(2);
  release();
});

it("does no work per commit when no capture starts", async () => {
  const { hook, target } = await loadedPage();
  commitOn(target);
  vi.advanceTimersByTime(10_000);
  // The grace ended with no capture: what it kept is dropped, and later commits are not walked.
  expect(hook.drainReactStats().commits).toBe(0);
  commitOn(target);
  expect(hook.drainReactStats().commits).toBe(0);
});

it("stops when the last capture stops, and starts again with a new one", async () => {
  const { hook, target } = await loadedPage();
  vi.advanceTimersByTime(10_000);
  const release = hook.holdReactStats();
  commitOn(target);
  release();
  release();
  expect(hook.drainReactStats().commits).toBe(0);
  commitOn(target);
  expect(hook.drainReactStats().commits).toBe(0);
  const again = hook.holdReactStats();
  commitOn(target);
  expect(hook.drainReactStats().commits).toBe(1);
  again();
});
