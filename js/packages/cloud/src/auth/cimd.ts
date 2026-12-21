import { type CimdOptions, createCimdClientDiscovery } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { extendOAuthProvider } from "@better-auth/oauth-provider";
import type { BetterAuthPlugin } from "better-auth";
import type { AuthDeps } from "./deps.js";

type Fetch = CimdOptions["fetchClientMetadataResource"];

const KEEP_SECONDS = 60 * 60;
/** How long an app's last good document counts while its site is down. */
const STALE_MS = 24 * 60 * 60_000;
const MAX_DOWN = 1_000;

/** A good document counts for an hour, whatever it says: every token check needs it, and VS Code's says `no-store`. */
function keepAnHour(answer: Response): Response {
  const headers = new Headers(answer.headers);
  for (const name of ["age", "date", "expires", "vary"]) headers.delete(name);
  headers.set("cache-control", `max-age=${KEEP_SECONDS}`);
  return new Response(answer.status === 304 ? null : answer.body, { status: answer.status, headers });
}

/** `read`, noting in `down` the addresses whose site did not answer. A refusal, such as a 404, is an answer. */
const noting = (read: Fetch, down: Set<string>): Fetch => async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (down.size >= MAX_DOWN) down.clear();
  down.add(url);
  const answer = await read(input, init);
  if (answer.status < 500 && answer.status !== 429) down.delete(url);
  return answer.status === 200 || answer.status === 304 ? keepAnHour(answer) : answer;
};

/** CIMD: a client (VS Code, ChatGPT) names itself by an HTTPS address instead of registering. Its site may be down for a day. */
export function cimdPlugin(deps: AuthDeps): BetterAuthPlugin {
  const down = new Set<string>();
  // The default fetch resolves DNS once, refuses private addresses, and never follows a redirect.
  const read = noting(deps.fetchClientMetadata ?? fetchClientMetadataResource, down);
  const discovery = createCimdClientDiscovery({ fetchClientMetadataResource: read, metadataRevalidationInterval: "60m" });
  const resolve: typeof discovery.resolve = async (ctx, clientId, existing) => {
    try {
      return await discovery.resolve(ctx, clientId, existing);
    } catch (err) {
      const checked = existing?.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
      if (!down.has(clientId) || Date.now() - checked > STALE_MS) throw err;
      return existing;
    }
  };
  return { id: "cimd", init: (ctx) => extendOAuthProvider(ctx, { clientDiscovery: { ...discovery, resolve } }) };
}
