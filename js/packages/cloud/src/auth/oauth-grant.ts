import { getOAuthProviderApi, verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, freshSessionMiddleware, isAPIError } from "better-auth/api";
import type { Db } from "../db/db.js";
import { audit } from "../repo/audit.js";
import { createGrant } from "../repo/grants.js";
import { membership } from "../repo/orgs.js";
import { inOrg } from "../repo/trace-join.js";
import { ACCESS_PREFIX, OFFLINE_SCOPE, words } from "./oauth.js";

const MAX_PROJECTS = 500;

interface GrantBody {
  organizationId?: unknown;
  projectIds?: unknown;
  allProjects?: unknown;
  oauth_query?: unknown;
}

const bad = (message: string) => new APIError("BAD_REQUEST", { message });

/** The app (OAuth client) of a signed query from the consent page. Throws when the signature or its time is off. */
async function clientOf(query: unknown, secret: string): Promise<string> {
  if (typeof query !== "string" || !(await verifyOAuthQueryParams(query, secret))) throw bad("This sign-in link is not valid any more. Connect the app again.");
  const clientId = new URLSearchParams(query).get("client_id");
  if (!clientId) throw bad("This sign-in link names no app.");
  return clientId;
}

/** The projects chosen: every one of `ids` must be in the organization. */
async function projectsOf(db: Db, orgId: string, body: GrantBody): Promise<{ allProjects: boolean; projectIds: string[] }> {
  if (body.allProjects === true) return { allProjects: true, projectIds: [] };
  const ids = Array.isArray(body.projectIds) ? [...new Set(body.projectIds.filter((x): x is string => typeof x === "string"))] : [];
  if (ids.length === 0) throw bad("Pick at least one project, or all of them.");
  if (ids.length > MAX_PROJECTS) throw bad(`Pick at most ${MAX_PROJECTS} projects.`);
  if ((await inOrg(db, orgId, ids)).length !== ids.length) throw bad("A project is not in this organization.");
  return { allProjects: false, projectIds: ids };
}

/** `POST /wizelens/oauth-grant`: the consent page's choice, saved before the consent itself. Needs a sign-in from the last 15 minutes. */
const grantEndpoint = (db: Db) =>
  createAuthEndpoint("/wizelens/oauth-grant", { method: "POST", use: [freshSessionMiddleware] }, async (ctx) => {
    const body = (ctx.body ?? {}) as GrantBody;
    const clientId = await clientOf(body.oauth_query, ctx.context.secret);
    const orgId = typeof body.organizationId === "string" ? body.organizationId : "";
    const { user, session } = ctx.context.session;
    if (!orgId || !(await membership(db, user.id, orgId))) throw new APIError("NOT_FOUND", { message: "Organization not found." });
    const [client] = await db.query<{ name: string | null }>("SELECT name FROM oauth_clients WHERE client_id = $1 AND disabled IS NOT TRUE", [clientId]);
    if (!client) throw bad("This app is not registered any more. Connect it again.");
    const projects = await projectsOf(db, orgId, body);
    const now = Date.now();
    const id = await db.tx(async (q) => {
      const grantId = await createGrant(q, { userId: user.id, orgId, clientId, ...projects }, session.id, now);
      await audit(q, orgId, `user:${user.id}`, "app.connect", { app: client.name ?? clientId, clientId, grantId, ...projects }, now);
      return grantId;
    });
    return ctx.json({ id });
  });

/** `/wizelens/oauth-verify`, server only: the active access token's claims, or null when it is refused. A check that could not be done throws. */
const verifyEndpoint = (db: Db) =>
  createAuthEndpoint("/wizelens/oauth-verify", { method: "POST", metadata: { SERVER_ONLY: true } }, async (ctx) => {
    const token = (ctx.body as { token?: unknown } | undefined)?.token;
    const opts = ctx.context.getPlugin("oauth-provider")?.options;
    if (typeof token !== "string" || !opts) return ctx.json(null);
    const provider = getOAuthProviderApi(ctx, opts);
    try {
      return ctx.json(await provider.requireActiveAccessToken(token));
    } catch (err) {
      if (!isAPIError(err)) throw err;
    }
    // Better Auth also says "invalid" when it could not read the app's document, so look the app up again: that throws.
    const hash = await provider.hashToken(token.slice(ACCESS_PREFIX.length), "access_token");
    const [row] = await db.query<{ client_id: string }>("SELECT client_id FROM oauth_access_tokens WHERE token = $1", [hash]);
    if (row) await provider.getClient(row.client_id);
    return ctx.json(null);
  });

/** Every authorization asks for refresh tokens too, so an agent on a schedule keeps its access, and always shows the consent page. */
const authorizeHook = {
  matcher: (ctx: { path?: string }) => ctx.path === "/oauth2/authorize",
  handler: createAuthMiddleware(async (ctx) => {
    const query: Record<string, unknown> = { ...ctx.query };
    const scope = words(query.scope);
    if (scope.length) query.scope = [...new Set([...scope, OFFLINE_SCOPE])].join(" ");
    // Better Auth runs this again inside the consent POST; asking there too would show the page for ever.
    const prompt = words(query.prompt);
    if (ctx.request?.method === "GET" && !prompt.includes("none")) query.prompt = [...new Set([...prompt, "consent"])].join(" ");
    return { context: { query } };
  }),
};

/** The cloud's part of OAuth: which organization and projects a connected app reads, and token checks for the MCP route. */
export function grantPlugin(db: Db): BetterAuthPlugin {
  return { id: "wizelens-oauth", endpoints: { wizelensOAuthGrant: grantEndpoint(db), wizelensOAuthVerify: verifyEndpoint(db) }, hooks: { before: [authorizeHook] } } as BetterAuthPlugin;
}
