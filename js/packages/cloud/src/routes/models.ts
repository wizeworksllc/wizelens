import { activeTags, alignNow, APDEX_PAGES, type Executor, INFRA_PARAMS, infraFound, type InfraPageName, infraPageOf, infraReadParams, ISSUE_PAGES, isPageName, isStructuredSearch, isTimeRange, LIST_SEARCH_KIND, type ModelOf, type PageContext, type PageName, pageContext, pageListOf, runPage, runPageBase, type SearchQuery, searchTraceIds, SETTLE_BEHIND_MS, TIME_RANGES, type TimeRange, type TimeWindow } from "@wizeworks/lens-core/internal";
import type { CloudApp, Ctx } from "../app.js";
import { fail, sendJson } from "../http/http.js";
import type { Router } from "../http/router.js";
import { servicesOf } from "../repo/trace-read.js";
import { metricParamsOf, metricRange, projectMetrics } from "./metrics.js";
import { projectScope, type TenantScope } from "../telemetry/store.js";
import { type ProjectRef, type ReadScope, readScopeOf, scopeFacts, scopeRetentionMs } from "./scope.js";
import { scopeApdex, scopeIssues, scopePackages, scopeTags } from "./scope-state.js";

const CACHE_MS = 15_000;
const CACHE_MAX = 500;
/** What a list page found is kept this long for the dashboard, also when new data arrives: a click on sort, a filter, or a page picks from it at once. */
const FOUND_MS = 60_000;
const FOUND_MAX = 20;
/** Hosts and Kubernetes: just under the 30 seconds after which the dashboard asks again. */
const INFRA_MS = 25_000;
const DAY_MS = 86_400_000;
const RESERVED = new Set(["project", "org", "range", "env"]);
type Cache = Map<string, { atMs: number; value: Promise<unknown>; projects: readonly string[] }>;
const cache: Cache = new Map();
const foundLists: Cache = new Map();

/** The kept answer, or one run of `make` that every request for the same page shares while it runs. A failed run is not kept. */
function shared<T>(key: string, now: number, projects: readonly string[], make: () => Promise<T>): Promise<T> {
  return keep(cache, CACHE_MS, CACHE_MAX, key, now, projects, make);
}

function keep<T>(cache: Cache, ms: number, max: number, key: string, now: number, projects: readonly string[], make: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && now - hit.atMs < ms) return hit.value as Promise<T>;
  const value = make();
  if (cache.size >= max) cache.delete(cache.keys().next().value!);
  cache.set(key, { atMs: now, value, projects });
  value.catch(() => cache.get(key)?.value === value && cache.delete(key));
  return value;
}

/** Drop the cached pages of every read with this project when it gets new data, so the dashboard's reload sees it. */
export function forgetModels(projectId: string): void {
  for (const [key, hit] of cache) if (hit.projects.includes(projectId)) cache.delete(key);
}

/** Model parameters: every query value except the ones that pick the data. */
const paramsOf = (url: URL): Record<string, string> => Object.fromEntries([...url.searchParams].filter(([k]) => !RESERVED.has(k)).sort());

/** The projects a page reads, and its telemetry scope. */
export interface PageScope {
  projects: readonly ProjectRef[];
  scope: TenantScope;
}

/** One page's numbers for one project (alerts, MCP, shares). */
export const projectPage = <P extends PageName>(app: CloudApp, project: { id: string; orgId: string }, page: P, range: TimeRange, params: Record<string, string> = {}, env?: string) =>
  scopePage(app, { projects: [project], scope: projectScope(project) }, page, range, params, env);

/** What a page reads besides telemetry: issue states, Apdex targets, and trace ids of a structured search. */
async function pageExtras(app: CloudApp, r: PageScope, page: PageName, params: Record<string, string>, w: TimeWindow, env?: string) {
  const issues = ISSUE_PAGES.has(page) ? { issues: await scopeIssues(app, r.projects) } : {};
  const apdex = APDEX_PAGES.has(page) ? { apdex: await scopeApdex(app, r.projects) } : {};
  const kind = LIST_SEARCH_KIND[page];
  const run = (q: SearchQuery) => app.telemetry.search(r.scope, q);
  const search = kind && isStructuredSearch(params.q) ? { searchIds: await searchTraceIds(run, kind, params.q!, w, env, activeTags(await scopeTags(app, r.projects))) } : {};
  const packages = page === "security" ? await scopePackages(app, r.projects) : {};
  return { ...issues, ...apdex, ...search, ...packages };
}

/** One page's numbers for the projects of a read, from their stats tables. Cached for 15 seconds, like the dashboard's. With `reuse` a list page may pick from what it found up to a minute ago. */
export async function scopePage<P extends PageName>(app: CloudApp, r: PageScope, page: P, range: TimeRange, params: Record<string, string> = {}, env?: string, reuse = false): Promise<ModelOf<P>> {
  const keepMs = await scopeRetentionMs(app, r.projects);
  if (TIME_RANGES[range].ms > keepMs) fail(400, "This range is longer than these projects keep data.");
  const now = alignNow(app.config.now());
  const { slowQueryMs } = await scopeFacts(app, r.projects);
  const ids = [...r.scope.projects].sort();
  const read = async <T>(params: Record<string, string>, run: (pc: PageContext, ex: Executor) => Promise<T>): Promise<T> => {
    const t = app.telemetry;
    const pc = pageContext(range, now, params, { slowQueryMs, scope: ids.join(",") }, await t.settling(r.scope, { env, before: app.config.now() - SETTLE_BEHIND_MS }));
    // Only a custom window (`from`, `to`) can start before what is kept; a named range snaps into a bucket that is still kept.
    if (pc.custom && now - pc.window.from > keepMs + 15 * 60_000) fail(400, "This time window starts before these projects keep data.");
    return run({ ...pc, ...(await pageExtras(app, r, page, params, pc.window, env)) }, t.executor(r.scope, keepMs, env, page));
  };
  const list = reuse ? pageListOf(page) : null;
  if (list) {
    const own = Object.fromEntries(Object.entries(params).filter(([k]) => !list.params.includes(k)));
    const key = JSON.stringify([ids, page, range, env, own, slowQueryMs]);
    return list.view(await keep(foundLists, FOUND_MS, FOUND_MAX, key, app.config.now(), ids, () => read(own, (pc, ex) => runPageBase(page, list, pc, ex))), params);
  }
  const key = JSON.stringify([ids, page, range, env, params, now, slowQueryMs]);
  return shared(key, app.config.now(), ids, () => read(params, (pc, ex) => runPage(page, pc, ex)));
}

/** `GET api/models/metrics?project=&range=&env=&metric=&service=&group=&stat=&q=`: the metrics page, from the newest points. */
async function metrics(ctx: Ctx, r: ReadScope): Promise<void> {
  const range = metricRange(ctx, (await scopeRetentionMs(ctx.app, r.projects)) / DAY_MS);
  const now = alignNow(ctx.app.config.now());
  const env = ctx.url.searchParams.get("env") || undefined;
  const params = metricParamsOf(ctx.url.searchParams);
  const ids = [...r.scope.projects].sort();
  const key = JSON.stringify([ids, "metrics", range, env, params, now]);
  sendJson(ctx.res, 200, await shared(key, ctx.app.config.now(), ids, () => projectMetrics(ctx.app.telemetry, r.scope, range, params, { now, env })));
}

/** `GET api/models/hosts` and `api/models/kubernetes`: host and Kubernetes metrics with the services on them. */
async function infra(ctx: Ctx, r: ReadScope, page: InfraPageName): Promise<void> {
  const range = metricRange(ctx, (await scopeRetentionMs(ctx.app, r.projects)) / DAY_MS);
  const now = alignNow(ctx.app.config.now());
  const env = ctx.url.searchParams.get("env") || undefined;
  const params = Object.fromEntries(INFRA_PARAMS.flatMap((k) => (ctx.url.searchParams.get(k) ? [[k, ctx.url.searchParams.get(k)!.slice(0, 300)]] : [])));
  const ids = [...r.scope.projects].sort();
  const own = infraReadParams(params);
  const key = JSON.stringify([ids, page, range, env, own]);
  const found = await keep(foundLists, INFRA_MS, FOUND_MAX, key, ctx.app.config.now(), ids, async () => {
    const data = await ctx.app.telemetry.infraData({ scope: r.scope, env }, range, own, now);
    const registry = [...(await servicesOf(ctx.app.db, r.projects.map((p) => p.id), ctx.app.config.now())).values()].flat().filter((s) => !env || (s.environment ?? "") === env);
    return infraFound(page, data, registry);
  });
  sendJson(ctx.res, 200, infraPageOf(found, params));
}

/** `GET api/models/<page>?project=&range=&env=&...`: one page's numbers, from the stats tables of one project or all of an organization's. */
async function model(ctx: Ctx): Promise<void> {
  const page = ctx.params.page!;
  if (page !== "metrics" && page !== "hosts" && page !== "kubernetes" && !isPageName(page)) return fail(404, `No model named "${page}".`);
  const r = await readScopeOf(ctx);
  if (page === "metrics") return metrics(ctx, r);
  if (page === "hosts" || page === "kubernetes") return infra(ctx, r, page);
  const range = ctx.url.searchParams.get("range") ?? "24h";
  if (!isTimeRange(range)) return fail(400, `Unknown range "${range}".`);
  const env = ctx.url.searchParams.get("env") || undefined;
  sendJson(ctx.res, 200, await scopePage(ctx.app, r, page, range, paramsOf(ctx.url), env, true));
}

export function modelRoutes(r: Router<Ctx>): void {
  r.on("GET", "api/models/:page", model);
}
