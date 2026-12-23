import type { PageName } from "@wizeworks/lens-core/internal";
import type { Scope } from "./prefs";
import { ALL_PROJECTS, setProjectParams } from "./projectScope";

/** A page model's address. The same view always gives the same text, so the choices written into the address bar after a click do not load the page again. */
export function modelUrl(page: PageName, params: Record<string, string>, range: string, scope: Pick<Scope, "project" | "org" | "env">): string {
  const q = new URLSearchParams({ ...params, range });
  setProjectParams(q, scope);
  // The organization only matters when all of its projects are read.
  if (q.get("project") !== ALL_PROJECTS) q.delete("org");
  if (scope.env) q.set("env", scope.env);
  q.sort();
  return `./api/models/${page}?${q.toString()}`;
}
