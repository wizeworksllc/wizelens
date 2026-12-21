import type { Client as McpClient } from "@modelcontextprotocol/sdk/client/index.js";
import { afterEach, expect, it, vi } from "vitest";
import { forgetVerified } from "./auth/verify-cache.js";
import type { Cloud } from "./server.js";
import { setupOwner, startCloud } from "./test/cloud.js";
import { connectWithOAuth, consentAs, REDIRECT, TestAuth } from "./test/oauth.js";

// VS Code and ChatGPT name themselves by an HTTPS address (a Client ID Metadata Document) before they try registering.
const CLIENT_ID = "https://client.example/oauth/client.json";
const DOCUMENT = { client_id: CLIENT_ID, client_name: "VS Code", redirect_uris: [REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" };

/** Answers only the one metadata address, as the real fetch answers only public HTTPS addresses. */
const fetched: string[] = [];
const site = { status: 200 };
const fetchClientMetadata = async (input: Parameters<typeof fetch>[0]) => {
  const url = String(input instanceof Request ? input.url : input);
  fetched.push(url);
  if (site.status !== 200) return new Response("down", { status: site.status });
  return url === CLIENT_ID ? Response.json(DOCUMENT, { headers: { "Cache-Control": "no-store" } }) : new Response("no", { status: 404 });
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
  site.status = 200;
  vi.useRealTimers();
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

/** A connected agent's calls, `hours` from now, each with a new token check. The token itself outlives the test. */
async function agentLater() {
  let url: string;
  ({ cloud, url } = await startCloud({ fetchClientMetadata }));
  const { owner, orgId, projectId } = await setupOwner(cloud, url);
  const auth = new MetadataAuth(consentAs(url, owner, { organizationId: orgId, projectIds: [projectId] }));
  agent = await connectWithOAuth(`${url}/_wizelens/mcp`, auth);
  await cloud.app.db.query("UPDATE oauth_access_tokens SET expires_at = now() + interval '3 days'");
  const start = Date.now();
  return async (hours: number, token = auth.saved!.access_token) => {
    forgetVerified();
    vi.useFakeTimers({ toFake: ["Date"], now: start + hours * 3_600_000 });
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    return (await fetch(`${url}/_wizelens/mcp`, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }) })).status;
  };
}

it("reads a client's document once an hour, also when it says no-store", async () => {
  const call = await agentLater();
  const before = fetched.length;
  expect([await call(0), await call(0.2), await call(0.4)]).toEqual([200, 200, 200]);
  expect(fetched.length).toBe(before);
});

it("keeps an app connected for a day while its site is down, and then says try again, not sign in again", async () => {
  const call = await agentLater();
  site.status = 503;
  const before = fetched.length;
  expect(await call(2)).toBe(200);
  expect(fetched.length).toBeGreaterThan(before);
  expect(await call(30)).toBe(503);
  site.status = 200;
  expect(await call(31)).toBe(200);
  expect(await call(31, `wl_at_${"x".repeat(32)}`)).toBe(401);
});
