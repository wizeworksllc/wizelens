// When new data reloads the page: at most once per `minMs`, and never while the tab is hidden.

/** Reloads on new data at most this often: a busy project announces every 2 s, and each reload runs every page query again. */
export const MIN_RELOAD_MS = 10_000;

export interface GateDeps {
  now(): number;
  hidden(): boolean;
  later(fn: () => void, ms: number): void;
  reload(): void;
}

export interface ReloadGate {
  /** The host says the project has new data. */
  data(): void;
  /** The tab was shown again: reload if data came while it was hidden. */
  shown(): void;
}

/** Reload now when the last one is old enough, else once when the wait is over. Data that comes while waiting joins that one reload. */
export function reloadGate(d: GateDeps, minMs = MIN_RELOAD_MS): ReloadGate {
  let last = Number.NEGATIVE_INFINITY;
  let waiting = false;
  let missed = false;
  const fire = () => {
    last = d.now();
    d.reload();
  };
  const data = () => {
    if (d.hidden()) return void (missed = true);
    if (waiting) return;
    const wait = last + minMs - d.now();
    if (wait <= 0) return fire();
    waiting = true;
    d.later(() => {
      waiting = false;
      if (d.hidden()) missed = true;
      else fire();
    }, wait);
  };
  return {
    data,
    shown: () => {
      if (!missed) return;
      missed = false;
      data();
    },
  };
}
