import { useEffect, useSyncExternalStore } from "react";
import { useHost } from "./host";
import { getScope } from "./prefs";
import { checkRelease } from "./release";
import { projectQuery } from "./projectScope";
import { reloadGate } from "./reloadGate";
import { keepOpen } from "./stream";

// Live reloads on hosts with the "changes" capability: one event stream per tab, shared by every page, and a counter that moves when the project gets new data.
const shared = { url: "", stream: null as { close(): void } | null, users: 0, tick: 0, subs: new Set<() => void>() };

/** A release rolls out pod by pod, so the first answer after a restart can still be the old build: ask once more later. */
const RECHECK_MS = 90_000;

const gate = reloadGate({
  now: () => Date.now(),
  hidden: () => typeof document !== "undefined" && document.hidden,
  later: (fn, ms) => void setTimeout(fn, ms),
  reload: () => ((shared.tick += 1), shared.subs.forEach((fn) => fn())),
});
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => !document.hidden && gate.shown());

function acquire(url: string): void {
  if (shared.url !== url) {
    shared.stream?.close();
    shared.url = url;
    // The stream opens again after the host restarts, which is when a new release lands; data sent during the break was missed.
    shared.stream = keepOpen(url, {
      data: () => gate.data(),
      opened: (again) => {
        void checkRelease();
        if (again) (gate.data(), setTimeout(() => void checkRelease(), RECHECK_MS));
      },
    }, { open: (u) => new EventSource(u), later: (fn, ms) => void setTimeout(fn, ms) });
  }
  shared.users += 1;
}

function release(): void {
  shared.users -= 1;
  if (shared.users > 0) return;
  shared.stream?.close();
  shared.stream = null;
  shared.url = "";
}

const subscribe = (fn: () => void) => (shared.subs.add(fn), () => void shared.subs.delete(fn));

/** A number that grows each time the host says the project has new data; 0 on hosts without the stream. */
export function useChangeTick(): number {
  const live = useHost().has("changes") && typeof EventSource !== "undefined";
  const project = projectQuery();
  const url = live ? `./api/changes${project ? `?${project}` : ""}` : null;
  useEffect(() => {
    if (!url) return;
    acquire(url);
    return release;
  }, [url]);
  return useSyncExternalStore(subscribe, () => shared.tick);
}
