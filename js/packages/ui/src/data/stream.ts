// An event stream that comes back: a browser drops an EventSource for good on an error answer, as during a release.

export interface StreamEvents {
  data(): void;
  /** Opened, the first time or again after a break. */
  opened(again: boolean): void;
}

export interface StreamDeps {
  open(url: string): EventSource;
  later(fn: () => void, ms: number): void;
}

export const RETRY_MIN_MS = 2_000;
export const RETRY_MAX_MS = 60_000;

/** Open `url` and keep it open until `close` is called. */
export function keepOpen(url: string, on: StreamEvents, deps: StreamDeps): { close(): void } {
  let current: EventSource | null = null;
  let closed = false;
  let wait = RETRY_MIN_MS;
  let opens = 0;
  const connect = () => {
    const s = deps.open(url);
    current = s;
    s.addEventListener("data", () => on.data());
    s.addEventListener("open", () => ((wait = RETRY_MIN_MS), on.opened(opens++ > 0)));
    s.addEventListener("error", () => {
      if (closed || current !== s || s.readyState !== 2) return;
      deps.later(() => !closed && current === s && connect(), wait);
      wait = Math.min(wait * 2, RETRY_MAX_MS);
    });
  };
  connect();
  return {
    close() {
      closed = true;
      current?.close();
    },
  };
}
