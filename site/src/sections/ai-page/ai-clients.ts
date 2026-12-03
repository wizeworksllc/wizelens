// One-click installs and one-line setups for every AI client, from content/docs/ai-access.md (keep the two the same).
// The link formats are each client's own, read on its docs on 2026-12-03 (docs/AI-STORES-PLAN.md).

export const MCP_URL = "https://mcp.wizelens.com";
export const PLUGINS_REPO = "wizeworksllc/wizelens-plugins";
const DESCRIPTION = "Read-only access to your WizeLens traces, errors, slow queries, logs, metrics, and alerts.";

const enc = encodeURIComponent;
const base64 = (s: string) => btoa(s);

/** VS Code and GitHub Copilot: `vscode:mcp/install?{json}`, through vscode.dev so a web page can open it. */
export const vscodeLink = (): string =>
  `https://vscode.dev/redirect?url=${enc(`vscode:mcp/install?${enc(JSON.stringify({ name: "wizelens", type: "http", url: MCP_URL }))}`)}`;

/** Cursor (now Grok Build): the config as base64 JSON. */
export const cursorLink = (): string =>
  `cursor://anysphere.cursor-deeplink/mcp/install?name=wizelens&config=${enc(base64(JSON.stringify({ url: MCP_URL })))}`;

/** Kiro: the config as URL-encoded JSON. */
export const kiroLink = (): string => `https://kiro.dev/launch/mcp/add?name=WizeLens&config=${enc(JSON.stringify({ url: MCP_URL }))}`;

/** Goose: every field as its own parameter. */
export const gooseLink = (): string =>
  `goose://extension?url=${enc(MCP_URL)}&type=streamable_http&id=wizelens&name=WizeLens&description=${enc(DESCRIPTION)}`;

/** A client, with a one-click link where it has one, else the one command or the one place in its settings. */
export type AiClient = { name: string; href?: string; code?: string; steps?: string };

export const CLIENTS: AiClient[] = [
  { name: "Claude", steps: "Settings → Connectors → Add custom connector, then the address" },
  { name: "Claude Code", code: `/plugin install wizelens --marketplace ${PLUGINS_REPO}` },
  { name: "ChatGPT", steps: "On the web: Plugins → + → Add custom MCP server, then the address" },
  { name: "Codex", code: `codex mcp add wizelens --url ${MCP_URL} && codex mcp login wizelens` },
  { name: "VS Code and GitHub Copilot", href: vscodeLink() },
  { name: "Cursor", href: cursorLink() },
  { name: "Antigravity", code: `agy plugin install https://github.com/${PLUGINS_REPO}` },
  { name: "Gemini CLI", code: `gemini extensions install https://github.com/${PLUGINS_REPO}` },
  { name: "Kiro", href: kiroLink() },
  { name: "Goose", href: gooseLink() },
  { name: "Any other MCP client", steps: "Add a remote HTTP server with the address; it opens the WizeLens sign-in" },
];
