import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import type { BetterAuthPlugin } from "better-auth";
import type { AuthDeps } from "./deps.js";

/** CIMD: a client (VS Code, ChatGPT) names itself by an HTTPS address instead of registering. */
export function cimdPlugin(deps: AuthDeps): BetterAuthPlugin {
  return cimd({
    // Resolves DNS once, refuses private addresses, and never follows a redirect.
    fetchClientMetadataResource: deps.fetchClientMetadata ?? fetchClientMetadataResource,
    metadataRevalidationInterval: "60m",
  }) as unknown as BetterAuthPlugin;
}
