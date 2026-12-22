import { useEffect, useMemo, useState } from "react";
import { type MetricPoint, metricsModel, type MetricsModel, TIME_RANGES, type TimeRange } from "@wizeworks/lens-core/internal";
import { useRoute } from "../routes";
import { apiFetch } from "./api";
import { useHost, useRange } from "./host";
import { usePeriodParams } from "./models";
import { oneAtATime } from "./oneAtATime";
import { getScope, useServiceScope } from "./prefs";
import { setProjectParams } from "./projectScope";

/** Where the metrics page gets its numbers: the server computes them, the browser does from raw points, or the host has none. */
export type MetricsSource = "server" | "points" | "none";

export interface MetricsState {
  model: MetricsModel | null;
  /** True when the host keeps less than the chosen range, so the page shows the last hour. */
  clipped: boolean;
  loading: boolean;
  error: string | null;
  source: MetricsSource;
}

const REFRESH_MS = 10_000;
/** In-app add-ons keep metrics for one hour. */
const IN_APP_RANGE: TimeRange = "1h";

function useParams(extra: Record<string, string> | undefined): Record<string, string> {
  const { query } = useRoute();
  const [service] = useServiceScope();
  const period = usePeriodParams();
  // Which service is open is the page's own matter: the numbers stay the same.
  const { pick: _pick, show: _show, ...base } = Object.fromEntries(query);
  const key = new URLSearchParams({ ...period, ...(service && !base.service ? { service } : {}), ...base, ...extra }).toString();
  return useMemo(() => Object.fromEntries(new URLSearchParams(key)), [key]);
}

/** A number that goes up every `ms`, to load again while the page is open. */
function useTick(ms: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
  return tick;
}

function useLoad<T>(url: string | null, tick: number): { data: T | null; url: string | null; error: string | null } {
  const [state, setState] = useState<{ data: T | null; url: string | null; error: string | null }>({ data: null, url: null, error: null });
  const [loader] = useState(() =>
    oneAtATime<T>({
      load: (from) => apiFetch<T>(from),
      loaded: (from, data) => setState({ data, url: from, error: null }),
      failed: (from, error) => setState((s) => ({ ...s, url: from, error })),
    }),
  );
  useEffect(() => {
    if (!url) return;
    loader.ask(url);
    return () => loader.stop();
  }, [loader, url, tick]);
  return state;
}

function serverUrl(params: Record<string, string>, range: TimeRange): string {
  const scope = getScope();
  const q = new URLSearchParams({ ...params, range });
  setProjectParams(q, scope);
  if (scope.env) q.set("env", scope.env);
  return `./api/models/metrics?${q.toString()}`;
}

/** The metrics page model. Hubs and the cloud compute it; in-app add-ons send raw points and the browser computes it. `extra` adds to the route's query. */
export function useMetricsModel(extra?: Record<string, string>): MetricsState {
  const host = useHost();
  const [chosen] = useRange();
  const params = useParams(extra);
  const tick = useTick(REFRESH_MS);
  const source: MetricsSource = host.has("serverMetrics") ? "server" : host.has("metrics") ? "points" : "none";
  const clipped = source === "points" && TIME_RANGES[chosen].ms > TIME_RANGES[IN_APP_RANGE].ms;
  const range = clipped ? IN_APP_RANGE : chosen;
  const server = useLoad<MetricsModel>(source === "server" ? serverUrl(params, range) : null, tick);
  // The since value moves with the tick, so new points come in; the range only sets how far back.
  const since = useMemo(() => Date.now() - TIME_RANGES[range].ms, [range, tick]);
  const raw = useLoad<{ points: MetricPoint[] }>(source === "points" ? `./api/metrics/points?since=${Math.floor(since)}` : null, tick);
  const local = useMemo(
    () => (raw.data ? metricsModel({ points: raw.data.points, range, now: since + TIME_RANGES[range].ms, params }) : null),
    [raw.data, range, since, params],
  );
  if (source === "server") return { model: server.data, loading: !server.data && !server.error, error: server.error, source, clipped };
  if (source === "points") return { model: local, loading: !raw.data && !raw.error, error: raw.error, source, clipped };
  return { model: null, loading: false, error: null, source, clipped };
}
