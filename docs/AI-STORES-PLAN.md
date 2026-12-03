# WizeLens — AI Stores Plan

Written 2026-12-03. WizeLens has a hosted, read-only MCP server at `https://mcp.wizelens.com`, but no AI store lists
it. A person who does not already know the address cannot find it, and a person on ChatGPT, Gemini, Copilot, Cursor, or
Kiro must type a URL into a settings screen. This plan puts WizeLens in every store and directory that takes a remote
MCP server today, and gives every other client a one-click install.

Every requirement below was read on the vendor's own page on 2026-12-03. A line marked **(unverified)** is one the
research could not confirm on a primary page; check it again before relying on it.

Decisions (2026-12-03):

1. **One name: "WizeLens".** Never "WizeLens MCP" (OpenAI refuses brand + "MCP"). Registry name `com.wizelens/mcp`.
2. **One public repository for the client packages:** `wizeworksllc/wizelens-plugins`. Gemini CLI clones the
   repository it installs, Cursor requires an open-source repository, and Claude's plugin check refuses a repository
   over 50 MiB, so the packages cannot live in this monorepo. Every manifest is generated from one source file
   (`wizelens.json`) and checked against every store's limits by one script, so the stores never disagree.
3. **The server meets the strictest store, not each one.** Every tool carries `title` and all three hints. The
   authorization server takes Client ID Metadata Documents (CIMD) as well as dynamic registration, because the 2026-07-28
   MCP spec deprecates dynamic registration and VS Code, ChatGPT and Claude try CIMD first.
4. **No UI.** ChatGPT and Claude both accept a data-only app. A UI is a later decision.
5. **No upsell in tool output.** OpenAI refuses plans or upgrade prompts in tool results. The MCP output has none today
   (checked); keep it that way.
6. **No Desktop extension (`.mcpb`).** Anthropic's directory stopped taking them, and they are for local servers.
7. **Skipped, with the reason:** Windows agent registry (no vendor catalog), Smithery (proxy closed 2026-10-31, curated
   only), PulseMCP (paused; it reads the official registry), Zed (no new MCP extensions; moving to the registry), Roo
   Code, Augment, JetBrains, Meta, Grok app (curated, no path), Google Cloud Marketplace and Gemini Enterprise (A2A
   agents only), OpenAI Agent Builder (shut down 2026-11-30), Continue Hub (gone).

## Status

| Phase | What | Who | State |
|---|---|---|---|
| A | Server: tool titles and hints, server icon, CIMD, verification files | Claude | Building |
| B | `wizelens-plugins`: every package, generated and checked | Claude | Building |
| C | Listing copy, test cases, icons, screenshots | Claude | Building |
| D | Site and docs: one-click installs for every client | Claude | Building |
| E | Release A–D, publish the repository and the registry entry | Claude, after Brandon's yes | Waiting |
| F | Store submissions that need a person's account | Brandon, Claude prepares | Waiting |
| G | Microsoft 365 Copilot and Copilot Studio | Brandon (accounts), Claude | Later |
| H | MCP 2026-07-28 (stateless) and a server card | Claude | Later |

## The channels

Ranked by the people each one reaches. "Path" is how WizeLens gets in.

| # | Channel | Path | Blocker today |
|---|---|---|---|
| 1 | **ChatGPT + Codex** (one plugin directory) | ZIP at platform.openai.com/plugins | Org verification, reviewer account, demo video |
| 2 | **Claude** (connectors + Claude Code plugins, one portal) | claude.ai/directory/manage | Owner on a paid plan submits |
| 3 | **Gemini app and Search** (Google Connected Apps) | Apply, then Connected Console | Access request, reviewer account |
| 4 | **Microsoft 365 Copilot** (Agent Store) | Partner Center | PartnerID, Entra tenant, Copilot test tenant |
| 5 | **Copilot Studio / Foundry** | MCP certification intake form | Same, plus a Key Vault in our tenant |
| 6 | **GitHub Copilot + VS Code** | Official MCP Registry, then partnerships@github.com | None |
| 7 | **Cursor (now Grok Build)** | cursor.com/marketplace/publish | Public repo; review can take 7+ weeks |
| 8 | **Gemini CLI** | Public repo with topic `gemini-cli-extension` | Public repo |
| 9 | **Kiro** | kiro.dev/registry/submit | Public repo |
| 10 | **Docker MCP Catalog** | Pull request to docker/mcp-registry | None |
| 11 | **Cline** | Issue on cline/mcp-marketplace | Slow queue |
| 12 | **Goose** | Pull request to aaif-goose/goose `servers.json` | None |
| 13 | **Glama, mcp.so, MCP Market, awesome-remote-mcp-servers** | Registry sync, forms, pull request | None |
| 14 | **Devin Desktop (Windsurf), Perplexity, Mistral Le Chat** | Registry; email for the curated lists | Curated |

## Phase A — Server

1. **Tool titles and hints.** Claude's review flags a tool without `title`; ChatGPT's wants explicit
   `readOnlyHint`, `destructiveHint` and `openWorldHint` booleans on every tool. `READ_ONLY` in
   `js/packages/node/src/mcp-shared.ts` becomes `{ readOnlyHint: true, destructiveHint: false, idempotentHint: true,
   openWorldHint: false }`, and every `registerTool` gets a `title` ("List traces", "Find N+1 queries"…). The .NET
   tools get `Title` the same way, so every host answers alike.
2. **Server identity.** `serverInfo` gets `title: "WizeLens"`, `websiteUrl`, and `icons` (the mark, served from
   wizelens.com), as the 2025-11-25 spec allows.
3. **CIMD.** Add `@better-auth/cimd` to the cloud's auth plugins, so the authorization server metadata says
   `client_id_metadata_document_supported: true`. Dynamic registration stays on: Claude, Gemini CLI, Mistral and
   Perplexity use it. Client ids seen: `https://vscode.dev/oauth/client-metadata.json`,
   `https://chatgpt.com/oauth/client.json`.
4. **Verification files.** Stores prove we own the address by fetching a file from it. One config,
   `WIZELENS_CLOUD_WELL_KNOWN` (a JSON object of file name → body), serves each at `/.well-known/<name>` on the MCP
   origin, 200, no redirect, `text/plain` or JSON by content. Names used: `openai-apps-challenge`,
   `google-connected-apps`, `glama.json`. Only names on an allowlist are served.
5. **Registry proof.** `site/public/.well-known/mcp-registry-auth` holds `v=MCPv1; k=ed25519; p=<public key>`. The
   private key is the `MCP_REGISTRY_KEY` secret of `wizelens-plugins` only.

Already right (checked live 2026-12-03): 401 with `WWW-Authenticate: Bearer resource_metadata=…, scope=…`; protected
resource metadata whose `resource` is exactly `https://mcp.wizelens.com`; S256 PKCE; `none` among token auth methods;
`authorization_response_iss_parameter_supported: true` (so ChatGPT uses its fixed redirect); refresh tokens rotate;
password sign-in (reviewers cannot use magic links).

## Phase B — `wizelens-plugins`

```
wizelens.json                 the one source: name, copy, URLs, scopes, icon
gemini-extension.json  GEMINI.md          Gemini CLI (root, as the gallery crawler wants)
.cursor-plugin/plugin.json  mcp.json  assets/logo.png        Cursor / Grok Build
.claude-plugin/marketplace.json                              Claude Code marketplace "wizelens"
plugins/wizelens/.claude-plugin/plugin.json  .mcp.json  skills/  Claude Code plugin
openai/plugin.json  openai/mcp.json  openai/assets/          ChatGPT + Codex ZIP
registry/server.json                                         official MCP Registry
docker/server.yaml  docker/tools.json  docker/readme.md      Docker MCP Catalog
goose/server.json  cline/llms-install.md                     Goose, Cline
microsoft/                                                   M365 app package (phase G)
scripts/build.mjs  scripts/check.mjs                         generate, then check every limit
.github/workflows/publish.yml                                registry publish on a tag
```

The Claude Code plugin ships one skill, `investigate`: how to answer "what broke?" with WizeLens (overview → problems →
trace → fix), so the plugin is worth more than the connector alone.

`scripts/check.mjs` fails the build on any limit below:

| Store | Limit |
|---|---|
| Registry | `description` ≤ 100 |
| Claude | name ≤ 100, one-liner ≤ 200, description ≤ 2,000, tool names ≤ 64; README ≥ 40 words; plugin name lowercase-hyphen ≤ 64 |
| ChatGPT | display name ≤ 30, subtitle ≤ 30, description ≤ 4,000; exactly 5 positive and 3 negative test cases |
| Google | description one sentence < 30 words; ≥ 3 capabilities; ≥ 3 prompts, ≥ 2 start with `@WizeLens`, ≥ 1 names it mid-sentence; icon 512×512 ≤ 1 MB |
| Microsoft | short name ≤ 30, short description ≤ 80 (unverified), long ≤ 4,000; icons 192×192 and 32×32; ≥ 3 starters; ASCII only |
| Cline | logo 400×400 PNG |

## Phase C — Listing material

In `wizelens-plugins/listings/`: the copy for each store within its limits, ChatGPT's 5 + 3 test cases, Google's
capabilities and prompts, Claude's use cases, Microsoft's conversation starters, and the icons cut from
`images/PNG/icon@4x.png` (512, 400, 192, 48; a white 32×32 outline). Screenshots are real Claude and ChatGPT sessions
against the reviewer organization, never mock-ups.

**Reviewer account.** Every human review asks for one: password sign-in, no two-step, sample data already there.
`reviewer@wizelens.com` in a "WizeLens Demo" organization whose one project is fed by the samples in `samples/`. Its
password goes in each portal's review field, never in a repository.

## Phase D — Site and docs

`/docs/ai-access/` and the `/ai/` page get an **Add WizeLens to…** block: a button per client that installs in one
click where the client has a link (VS Code, Cursor, Kiro, Goose, Devin Desktop), and the one command or one setting
where it does not (Claude, Claude Code, Codex, Gemini CLI, ChatGPT, Copilot CLI, Zed, JetBrains). The links are
generated from `wizelens.json` so they never drift.

Privacy policy: one added line, that what a connected AI app reads goes to that app's company under its own terms
(ChatGPT's review checks recipients and user controls).

## Phase E — Publish (after Brandon's yes)

1. Release phase A (cloud and site), then check it live: tool list shows titles, metadata advertises CIMD.
2. Create `wizeworksllc/wizelens-plugins` (public, MIT), topic `gemini-cli-extension`.
3. Publish `com.wizelens/mcp` to the official registry.
4. Pull requests and issues: Docker MCP Catalog, Goose, awesome-remote-mcp-servers, Cline. Forms: Kiro, mcp.so (free),
   MCP Market (free), Glama (claim), cursor.directory.
5. Email partnerships@github.com for github.com/mcp.

## Phase F — Submissions that need a person

| Store | What Brandon does | Claude has ready |
|---|---|---|
| ChatGPT + Codex | Verify the OpenAI org; upload the ZIP; paste the reviewer password; record the demo | ZIP, copy, 8 test cases, verification token served |
| Claude | On a paid plan as Owner: claude.ai/directory/manage → Submit new → MCP connector, then Plugin bundle (connect GitHub) | Copy, use cases, icon, repo |
| Google | Send the access request; then Connected Console | Copy, prompts, icon, verification file |
| Cursor | cursor.com/marketplace/publish (signed in) | Repo, logo |

## Phase G — Microsoft (later)

Needs, in order: an Entra tenant for WizeWorks, a Microsoft AI Cloud Partner Program PartnerID, business verification,
the "Microsoft 365 and Copilot" program, and a Copilot-licensed test tenant. Then:

- **M365 Copilot Agent Store.** App manifest 1.30 with `agentConnectors` → `remoteMcpServer`, built and submitted with
  `wiqd` (Work IQ Dev Tools). Its dynamic registration needs a **confidential** client ("DCR without a client secret
  isn't supported yet"); the static alternative is one confidential client with redirect
  `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect`. Store rules to meet: p50 2 s / p75 5 s / p99 9 s,
  99.9 % up, 3+ working starters, calls from the verified publisher's domain.
- **Copilot Studio certification (preview).** Intake form; package of `manifest.json`, `mcptools.json`, `intro.md`;
  auth from a Key Vault in our tenant (`ClientId`, `ClientSecret`, `AuthorizationUrl`, `TokenUrl`) read by Microsoft's
  app `8e91e74f-afe9-41cd-8c3f-17a9562a74ea`. Copilot Studio does **not** do PKCE, so this is one static client with
  `require_pkce: false`, its own client, and nothing else.

## Phase H — Later

- **MCP 2026-07-28.** Stateless: no `initialize`, a required `server/discover`. The TypeScript SDK we use (1.32,
  latest) speaks 2025-11-25, and every client still negotiates down to it. Move to `@modelcontextprotocol/server` 2.x
  when the major clients send 2026-07-28 by default.
- **Server card** (`/server-card`, SEP-2127, still beta).
- **Sparx, Piggles, and the other WizeWorks products.** Same pattern, separate plans: their users are not developers,
  so the chat stores (ChatGPT, Claude, Gemini, Copilot) matter and the coding-agent ones do not, and a UI widget is
  likely worth it there.

## Sources (all read 2026-12-03)

- Anthropic: claude.com/docs/connectors/building/{submission, review-criteria, authentication, testing, mcpb},
  claude.com/docs/directory/publish, claude.com/docs/plugins/{submit, pre-submission-checklist},
  code.claude.com/docs/en/plugin-marketplaces.
- OpenAI: developers.openai.com/plugins/{deploy/submission, build/plugins}, developers.openai.com/apps-sdk/{app-submission-guidelines,
  build/auth, deploy/submission-errors}, learn.chatgpt.com/docs/extend/mcp, help.openai.com/en/articles/12584461.
- Google: developers.google.com/connected-apps/mcp (+ gpc/prerequisites, gpc/perform-the-steps),
  geminicli.com/docs/extensions/{releasing, reference}.
- Microsoft: learn.microsoft.com/microsoft-copilot-studio/mcp-certification, learn.microsoft.com/microsoft-365-copilot/extensibility/{build-mcp-plugins,
  plugin-authentication, publish-plugin-publicly, configure-plugin-mcp-servers}, Teams store validation guidelines.
- Registry and clients: modelcontextprotocol.io/registry/{quickstart, authentication, remote-servers},
  modelcontextprotocol.io/specification/versioning, code.visualstudio.com/docs/copilot/guides/mcp-developer-guide,
  docs.grok.com/build/agents-window/{plugins, mcp/install-links}, kiro.dev/docs/mcp/share,
  github.com/docker/mcp-registry CONTRIBUTING.md, github.com/cline/mcp-marketplace, glama.ai/mcp/faq,
  docs.devin.ai/desktop/cascade/mcp, goose-docs.ai/docs/getting-started/using-extensions.
