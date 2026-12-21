import type { Ctx } from "../app.js";
import { grantById } from "../repo/grants.js";
import { membership } from "../repo/orgs.js";
import { hiddenProjects } from "../repo/project-roles.js";
import { inOrg, orgProjectIds } from "../repo/trace-join.js";
import { GRANT_CLAIM, MCP_SCOPE, mcpResources } from "./oauth.js";
import type { AppPrincipal } from "./principal.js";
import { can } from "./roles.js";
import { fail } from "../http/http.js";
import { verifiedClaims } from "./verify-cache.js";

interface Claims {
  sub?: unknown;
  scope?: unknown;
  aud?: unknown;
  client_id?: unknown;
  [GRANT_CLAIM]?: unknown;
}

/** The token names our MCP (or no resource, from older clients) and has the read scope. */
function fitsMcp(ctx: Ctx, c: Claims): boolean {
  const scopes = typeof c.scope === "string" ? c.scope.split(" ") : [];
  const aud = c.aud === undefined ? [] : Array.isArray(c.aud) ? c.aud : [c.aud];
  const ours = new Set(mcpResources(ctx.app.baseUrl(), ctx.app.config.mcpUrl));
  return scopes.includes(MCP_SCOPE) && aud.every((a) => typeof a === "string" && ours.has(a));
}

/** A connected app's access token: what its grant lets it read now. Undefined when the token, grant, or membership is gone. */
export async function appPrincipalOf(ctx: Ctx, token: string): Promise<{ orgId: string; principal: AppPrincipal } | undefined> {
  const verify = () => ctx.app.auth.api.wizelensOAuthVerify({ body: { token } });
  // An agent that hears 401 drops its tokens, so "could not check" is a 503.
  const claims = (await verifiedClaims(token, ctx.app.config.now(), verify).catch((err: unknown) => {
    console.error("[wizelens-cloud] could not check an app's token:", err);
    return fail(503, "Could not check the sign-in. Try again.");
  })) as Claims | null;
  if (!claims || !fitsMcp(ctx, claims) || typeof claims[GRANT_CLAIM] !== "string") return undefined;
  const { db } = ctx.app;
  const grant = await grantById(db, claims[GRANT_CLAIM], ctx.app.config.now());
  if (!grant || grant.userId !== claims.sub || grant.clientId !== claims.client_id) return undefined;
  const m = await membership(db, grant.userId, grant.orgId);
  if (!m || !can(m.role, "read")) return undefined;
  const hidden = await hiddenProjects(db, grant.orgId, grant.userId);
  const projectIds = (grant.allProjects ? await orgProjectIds(db, grant.orgId) : await inOrg(db, grant.orgId, grant.projectIds)).filter((id) => !hidden.has(id));
  const [client] = await db.query<{ name: string | null }>("SELECT name FROM oauth_clients WHERE client_id = $1", [grant.clientId]);
  return { orgId: grant.orgId, principal: { kind: "app", grantId: grant.id, userId: grant.userId, app: client?.name ?? grant.clientId, projectIds } };
}
