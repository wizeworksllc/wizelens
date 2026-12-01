import { collectCommit, type ComponentStats, type FiberLike } from "./fiber-stats.js";

// React reports every commit to this global hook. React DevTools and React Refresh use it too.
const HOOK_KEY = "__REACT_DEVTOOLS_GLOBAL_HOOK__";

interface FiberRootLike {
  current: FiberLike;
}

interface DevToolsHook {
  onCommitFiberRoot?: (...args: unknown[]) => unknown;
  __wizelens?: boolean;
}

const stats: ComponentStats = new Map();
const nextCommit = new Set<() => void>();
let commits = 0;
let firstMountMs: number | null = null;
let installed = false;
// Render stats are kept while a capture runs, and in the first seconds of the page, before the app can start one.
const GRACE_MS = 10_000;
let captures = 0;
let grace = true;

function dropStats(): void {
  stats.clear();
  commits = 0;
}

function endGrace(): void {
  grace = false;
  if (captures === 0) dropStats();
}

// The grace ends GRACE_MS after the page loads. Outside a browser there is no load, and stats are always kept.
function scheduleGraceEnd(): void {
  if (typeof document === "undefined" || typeof addEventListener !== "function") return;
  const later = () => void setTimeout(endGrace, GRACE_MS);
  if (document.readyState === "complete") later();
  else addEventListener("load", later, { once: true });
}

function createHook(): DevToolsHook & Record<string, unknown> {
  const renderers = new Map<number, unknown>();
  return {
    renderers,
    supportsFiber: true,
    isDisabled: false,
    inject(renderer: unknown) {
      renderers.set(renderers.size + 1, renderer);
      return renderers.size;
    },
    checkDCE() {},
    onScheduleFiberRoot() {},
    onCommitFiberRoot() {},
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
  };
}

/** Record one commit. Never throws: profiling must not break the app. */
export function handleCommit(root: unknown): void {
  try {
    const current = (root as FiberRootLike | null)?.current;
    if (!current) return;
    // The first commit of a root: the previous tree had no child yet.
    if (firstMountMs === null && current.alternate && !current.alternate.child) {
      firstMountMs = current.child?.actualDuration ?? current.actualDuration ?? null;
    }
    // Only commits that rendered an app component count: React also commits when nothing of the app re-rendered.
    if ((captures > 0 || grace) && collectCommit(current, stats) > 0) commits++;
  } catch {
    // An unknown React version: skip this commit.
  }
  const waiting = [...nextCommit];
  nextCommit.clear();
  waiting.forEach((cb) => cb());
}

/** Chain onto the React DevTools global hook, or create one. Call before React loads to see the first commit. */
export function installReactHook(target: object = globalThis): boolean {
  try {
    const g = target as Record<string, unknown>;
    if (!g[HOOK_KEY]) g[HOOK_KEY] = createHook();
    const hook = g[HOOK_KEY] as DevToolsHook;
    if (hook.__wizelens) return (installed = true);
    const prev = hook.onCommitFiberRoot;
    hook.onCommitFiberRoot = function (this: unknown, ...args: unknown[]) {
      handleCommit(args[1]);
      return typeof prev === "function" ? prev.apply(this, args) : undefined;
    };
    hook.__wizelens = true;
    scheduleGraceEnd();
    return (installed = true);
  } catch {
    return false;
  }
}

/** A capture starts: keep render stats until the returned release runs. Installs the hook when needed. */
export function holdReactStats(): () => void {
  installReactHook();
  captures++;
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    captures--;
    if (captures === 0 && !grace) dropStats();
  };
}

/** Component stats and the commit count since the last call. */
export function drainReactStats(): { stats: ComponentStats; commits: number } {
  const out = { stats: new Map(stats), commits };
  stats.clear();
  commits = 0;
  return out;
}

/** Duration of the first React commit (hydration or the first mount). Null when not seen. */
export const firstCommitMs = (): number | null => firstMountMs;

/** Resolves after the next React commit, or after `timeoutMs`. Right away when the hook is not installed. */
export function waitForCommit(timeoutMs: number): Promise<void> {
  if (!installed) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      nextCommit.delete(done);
      resolve();
    };
    const timer = setTimeout(done, timeoutMs);
    nextCommit.add(done);
  });
}
