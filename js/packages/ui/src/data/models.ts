import { useEffect, useMemo, useRef, useState } from "react";
import { type ActiveTag, activeTags, isStructuredSearch, LIST_SEARCH_KIND, memorySearchIds, memoryExecutor, type ModelOf, pageContext, type PageName, type Release, runPageSync, type SyncExecutor, type TimeRange, type Trace } from "@wizeworks/lens-core/internal";
import { CLIENT_PAGING, useRoute } from "../routes";
import { useCalmTick } from "./calmTick";
import { useChangeTick } from "./changes";
import { useIssueTick } from "./issues";
import { publishReleases } from "./releases";
import { useSharedModel } from "./sharedModel";
import { useHost, useRange } from "./host";
import { getPeriod, parseWindow, periodParams, useComparePref, useWindowPref } from "./period";
import { getScope, useServiceScope } from "./prefs";
import { provider, useData } from "./provider";
import { apiFetch } from "./api";
import { keepSeen, lastSeen, trackLoad } from "./pending";
import { currentTags, useTags } from "./tags";
import { setProjectParams } from "./projectScope";

export interface PageModel<P extends PageName> {
  model: ModelOf<P> | null;
  loading: boolean;
  error: string | null;
}

const DEFAULT_SLOW_QUERY_MS = 100;
const NO_PARAMS: Record<string, string> = {};
/** How often a server model is asked for again while the page is open; with a change stream, only as a fallback. */
const SERVER_REFRESH_MS = 15_000;
const STREAM_FALLBACK_MS = 120_000;
/** The bell reads a whole day on every page: once a minute, not on each change. */
const BELL_REFRESH_MS = 60_000;

/** Pages where `service` names a row or the page itself, not a filter: the chosen service does not apply there. */
const OWN_SERVICE: ReadonlySet<PageName> = new Set(["services", "service"]);

/** Model parameters: the period (custom window, compare), the chosen service, then the route's query (a link's values win). */
export function withScope(page: PageName, query: Record<string, string>, service: string, period: Record<string, string> = NO_PARAMS): Record<string, string> {
  const scoped: Record<string, string> = service && !OWN_SERVICE.has(page) && !query.service ? { service } : {};
  const own = Object.fromEntries(Object.entries(query).filter(([k]) => !CLIENT_PAGING.test(k)));
  return { ...period, ...scoped, ...own };
}

/** The period choices as model parameters, kept in step with the stored choices. */
export function usePeriodParams(): Record<string, string> {
  const [windowPref] = useWindowPref();
  const [compare] = useComparePref();
  return useMemo(() => periodParams(parseWindow(windowPref), compare), [windowPref, compare]);
}

function useParams(page: PageName, extra: Record<string, string> = NO_PARAMS): Record<string, string> {
  const { query } = useRoute();
  const [service] = useServiceScope();
  const period = usePeriodParams();
  const key = new URLSearchParams({ ...withScope(page, Object.fromEntries(query), service, period), ...extra }).toString();
  return useMemo(() => Object.fromEntries(new URLSearchParams(key)), [key]);
}

const executors = new WeakMap<readonly Trace[], Map<number, SyncExecutor>>();

/** One memory executor per trace list and threshold, shared by every page and export. */
function executorFor(traces: readonly Trace[], slowQueryMs: number): SyncExecutor {
  let byMs = executors.get(traces);
  if (!byMs) executors.set(traces, (byMs = new Map()));
  let ex = byMs.get(slowQueryMs);
  if (!ex) byMs.set(slowQueryMs, (ex = memoryExecutor(traces, { slowQueryMs })));
  return ex;
}

const NO_ACTIVE: readonly ActiveTag[] = [];

/** A page computed in the browser from the loaded traces, the same way hosts compute it from their database. */
function localModel<P extends PageName>(page: P, params: Record<string, string>, range: TimeRange, traces: readonly Trace[], now: number, slowQueryMs: number, tags: readonly ActiveTag[]): ModelOf<P> {
  const ctx = pageContext(range, now, params, { slowQueryMs });
  const kind = LIST_SEARCH_KIND[page];
  const search = kind && isStructuredSearch(params.q) ? { searchIds: memorySearchIds(traces, kind, params.q!, ctx.window, tags) } : {};
  return runPageSync(page, { ...ctx, ...search }, executorFor(traces, slowQueryMs));
}

function useLocalModel<P extends PageName>(page: P, params: Record<string, string>, enabled: boolean, fixed?: TimeRange): PageModel<P> {
  const data = useData();
  const [chosen] = useRange();
  const range = fixed ?? chosen;
  const slowQueryMs = data.info?.analysis?.slowQueryMs ?? DEFAULT_SLOW_QUERY_MS;
  const tags = useTags()?.active ?? NO_ACTIVE;
  const model = useMemo(
    () => (enabled ? localModel(page, params, range, data.traces, data.updatedMs, slowQueryMs, tags) : null),
    [enabled, page, data.traces, data.updatedMs, range, slowQueryMs, params, tags],
  );
  return { model, loading: data.loading, error: null };
}

function modelUrl(page: PageName, params: Record<string, string>, range: string): string {
  const scope = getScope();
  const q = new URLSearchParams({ ...params, range });
  setProjectParams(q, scope);
  if (scope.env) q.set("env", scope.env);
  return `./api/models/${page}?${q.toString()}`;
}

function useServerModel<P extends PageName>(page: P, params: Record<string, string>, enabled: boolean, fixed?: TimeRange, everyMs?: number): PageModel<P> {
  const [chosen] = useRange();
  const range = fixed ?? chosen;
  const { updatedMs } = useData();
  const { calm, loading } = useCalmTick(useChangeTick());
  const changes = `${calm}.${useIssueTick()}`;
  // New data reloads at once when the host streams changes; the old numbers stay on screen until the new ones arrive.
  const refreshMs = useHost().has("changes") ? STREAM_FALLBACK_MS : SERVER_REFRESH_MS;
  const tick = everyMs ? `${Math.floor(updatedMs / everyMs)}` : `${changes} ${Math.floor(updatedMs / refreshMs)}`;
  const url = enabled ? modelUrl(page, params, range) : null;
  // A page opened again shows its last numbers at once; the fresh ones replace them when they arrive.
  const [state, setState] = useState<{ url: string | null; model: ModelOf<P> | null; error: string | null }>(() => ({ url: null, model: lastSeen<ModelOf<P>>(url), error: null }));
  const shownUrl = useRef<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let live = true;
    const fresh = shownUrl.current !== url;
    const before = lastSeen<ModelOf<P>>(url);
    if (fresh && before) setState((s) => ({ ...s, model: before }));
    const load = apiFetch<ModelOf<P>>(url);
    void load.catch(() => undefined).finally(loading());
    // Only a load the person waits on shows the bar; a refresh in the background does not.
    void (fresh ? trackLoad(load) : load)
      .then((model) => {
        keepSeen(url, model);
        if (live) (shownUrl.current = url), setState({ url, model, error: null });
      })
      .catch((err: unknown) => live && setState((s) => ({ ...s, url, error: err instanceof Error ? err.message : String(err) })));
    return () => void (live = false);
  }, [url, tick, loading]);
  return { model: state.model, loading: state.url !== url && !state.error, error: state.error };
}

/** A model once, outside React: for exports. Same rules as `usePageModel`. */
export async function loadPageModel<P extends PageName>(page: P, query: Record<string, string>, range: TimeRange, server: boolean): Promise<ModelOf<P>> {
  const { window, compare } = getPeriod();
  const params = withScope(page, query, getScope().service, periodParams(window, compare));
  if (server) return apiFetch<ModelOf<P>>(modelUrl(page, params, range));
  const data = provider.getSnapshot();
  const slowQueryMs = data.info?.analysis?.slowQueryMs ?? DEFAULT_SLOW_QUERY_MS;
  return localModel(page, params, range, data.traces, data.updatedMs, slowQueryMs, activeTags(currentTags()));
}

/** The sidebar error count from the host (0 until it loads) on hosts that compute stats; null elsewhere, where the browser counts. */
export function useServerErrorCount(): number | null {
  const server = useHost().has("serverStats");
  // The same scope and period as the Errors page, so the badge and its "Unresolved" list agree.
  const [service] = useServiceScope();
  const period = usePeriodParams();
  const params = useMemo(() => withScope("badges", NO_PARAMS, service, period), [service, period]);
  const badges = useServerModel("badges", params, server);
  return server ? (badges.model?.errors ?? 0) : null;
}

/** The bell's notes and the logo dot: always the last day, every service. */
export function useBell(): ModelOf<"bell"> | null {
  const server = useHost().has("serverStats");
  const local = useLocalModel("bell", NO_PARAMS, !server, "24h");
  const remote = useServerModel("bell", NO_PARAMS, server, "24h", BELL_REFRESH_MS);
  return (server ? remote : local).model;
}

/** A page with these parameters only (and the chosen service), not the route's: for example a saved search's chart. */
export function usePageModelOf<P extends PageName>(page: P, own: Record<string, string>): PageModel<P> {
  const [service] = useServiceScope();
  const key = new URLSearchParams(withScope(page, own, service)).toString();
  const params = useMemo(() => Object.fromEntries(new URLSearchParams(key)), [key]);
  const server = useHost().has("serverStats");
  const local = useLocalModel(page, params, !server);
  const remote = useServerModel(page, params, server);
  return server ? remote : local;
}

/** One page's numbers. Hosts with `serverStats` compute them; otherwise the browser does, from the loaded traces. */
export function usePageModel<P extends PageName>(page: P, extra?: Record<string, string>, paused = false): PageModel<P> {
  const params = useParams(page, extra);
  const server = useHost().has("serverStats");
  const shared = useSharedModel(page);
  const local = useLocalModel(page, params, !server && !shared);
  const remote = useServerModel(page, params, server && !shared);
  const held = useHeld(server ? remote : local, paused, JSON.stringify(params));
  const shown = shared ? { model: shared.model as ModelOf<P>, loading: false, error: null } : held;
  const releases = (shown.model as { meta?: { releases?: Release[] } } | null)?.meta?.releases;
  useEffect(() => publishReleases(releases), [releases]);
  return shown;
}

/** While paused, the page keeps what it showed for the same parameters: new data waits. Changing a filter still loads. */
function useHeld<P extends PageName>(m: PageModel<P>, paused: boolean, key: string): PageModel<P> {
  const held = useRef<{ key: string; m: PageModel<P> } | null>(null);
  if (paused && held.current?.key === key) return held.current.m;
  if (m.model) held.current = { key, m };
  return m;
}
