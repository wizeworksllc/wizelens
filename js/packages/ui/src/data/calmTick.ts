import { useCallback, useEffect, useRef, useState } from "react";

// New data reloads a page, but a slow page must not reload all the time on a busy project: it rests after each load.

/** A page rests this many times as long as its load took, so it loads at most about a tenth of the time. */
const REST_FACTOR = 10;
const REST_MAX_MS = 120_000;

export const restMs = (tookMs: number): number => Math.min(tookMs * REST_FACTOR, REST_MAX_MS);

export interface CalmTick {
  /** Follows `tick`, but not while a load runs or rests. */
  calm: number;
  /** A load starts. Call the result when it ends, also on an error. */
  loading(): () => void;
}

/** `tick` slowed down to what the page's own loads allow. */
export function useCalmTick(tick: number): CalmTick {
  const [calm, setCalm] = useState(tick);
  const [restUntil, setRestUntil] = useState(0);
  const running = useRef(0);
  useEffect(() => {
    if (tick === calm || running.current > 0) return;
    const id = setTimeout(() => setCalm(tick), Math.max(0, restUntil - Date.now()));
    return () => clearTimeout(id);
  }, [tick, calm, restUntil]);
  const loading = useCallback(() => {
    const started = Date.now();
    running.current += 1;
    return () => {
      running.current -= 1;
      // Always a new value, so the effect looks at the newest tick again.
      const now = Date.now();
      setRestUntil((was) => Math.max(was + 1, now + restMs(now - started)));
    };
  }, []);
  return { calm, loading };
}
