import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import type { BetterAuthPlugin } from "better-auth";
import type { AuthDeps } from "./deps.js";

/**
 * Client ID Metadata Documents: an MCP client names itself by an HTTPS address (VS Code, ChatGPT), and the
 * authorization server reads the client's details there instead of registering it. Dynamic registration stays on.
 */
export function cimdPlugin(deps: AuthDeps): BetterAuthPlugin {
  return cimd({
    // Resolves DNS once, refuses private addresses, and never follows a redirect.
    fetchClientMetadataResource: deps.fetchClientMetadata ?? fetchClientMetadataResource,
    metadataRevalidationInterval: "60m",
  }) as unknown as BetterAuthPlugin;
}
