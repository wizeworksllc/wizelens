import type { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, expect, it } from "vitest";
import type { Cloud } from "./server.js";
import { setupOwner, startCloud } from "./test/cloud.js";
import { connectWithOAuth, consentAs, REDIRECT, TestAuth } from "./test/oauth.js";

// VS Code and ChatGPT name themselves by an HTTPS address (a Client ID Metadata Document) before they try registering.
const CLIENT_ID = "https://client.example/oauth/client.json";
const DOCUMENT = { client_id: CLIENT_ID, client_name: "VS Code", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };

/** Answers only the one metadata address, as the real fetch answers only public HTTPS addresses. */
const fetched: string[] = [];
const fetchClientMetadata = async (input: Parameters<typeof fetch>[0]) => {
  const url = String(input instanceof Request ? input.url : input);
  fetched.push(url);
  return url === CLIENT_ID ? Response.json(DOCUMENT, { headers: { "Cache-Control": "max-age=300" } }) : new Response("no", { status: 404 });
};

class MetadataAuth extends TestAuth {
  readonly clientMetadataUrl = CLIENT_ID;
}

let cloud: Cloud;
let agent: McpClient | undefined;
afterEach(async () => {
  await agent?.close();
  await cloud?.close();
  agent = undefined;
  fetched.length = 0;
});

it("says it takes client metadata documents, and keeps dynamic registration", async () => {
  let url: string;
  ({ cloud, url } = await startCloud({ fetchClientMetadata }));
  const as = (await (await fetch(`${url}/.well-known/oauth-authorization-server/_wizelens/api/auth`)).json()) as Record<string, unknown>;
  expect(as.client_id_metadata_document_supported).toBe(true);
  expect(as.registration_endpoint).toBe(`${url}/_wizelens/api/auth/oauth2/register`);
  expect(as.token_endpoint_auth_methods_supported).toContain("none");
});

it("connects a client that names itself by its metadata address, without registering", async () => {
  let url: string;
  ({ cloud, url } = await startCloud({ fetchClientMetadata }));
  const { owner, orgId, projectId } = await setupOwner(cloud, url);
  const auth = new MetadataAuth(consentAs(url, owner, { organizationId: orgId, projectIds: [projectId] }));
  agent = await connectWithOAuth(`${url}/_wizelens/mcp`, auth);
  expect(auth.client?.client_id).toBe(CLIENT_ID);
  expect(fetched).toContain(CLIENT_ID);
  expect((await agent.callTool({ name: "list_traces", arguments: {} })).isError).toBeFalsy();
  const log = (await owner.call<{ action: string; detail: Record<string, unknown> }[]>("GET", `api/orgs/${orgId}/audit`)).body;
  expect(log.find((l) => l.action === "app.connect")?.detail).toMatchObject({ app: "VS Code" });
});
