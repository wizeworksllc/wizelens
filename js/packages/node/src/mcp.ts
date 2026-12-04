import type { IncomingMessage, ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { registerFindTools } from "./mcp-find.js";
import { registerMetricTools } from "./mcp-metrics.js";
import { registerOverviewTool } from "./mcp-overview.js";
import { registerProblemTools } from "./mcp-problems.js";
import { registerPageTools } from "./mcp-page.js";
import { projectsSource, registerProjectTools, singleSource } from "./mcp-projects.js";
import { type McpDataSource, type McpProjects, type Source } from "./mcp-shared.js";
import { registerSearchTools } from "./mcp-search.js";
import { registerSecurityTools } from "./mcp-security.js";
import { registerTagTools } from "./mcp-tags.js";
import { registerTraceTools } from "./mcp-traces.js";
import { registerTrafficTools } from "./mcp-traffic.js";

export type { McpDataSource, McpProject, McpProjects, OverviewPage } from "./mcp-shared.js";

const isProjects = (d: McpDataSource | McpProjects): d is McpProjects => "projects" in d;

/** How the server names itself to a client: the title and icon a store or client shows. */
const IDENTITY = {
  name: "wizelens",
  title: "WizeLens",
  description: "Read-only access to your WizeLens traces, errors, slow queries, logs, metrics, and alerts.",
  websiteUrl: "https://wizelens.com/ai/",
  icons: [
    { src: "https://wizelens.com/icon.svg", mimeType: "image/svg+xml", sizes: ["any"] },
    { src: "https://wizelens.com/brand/icon-512.png", mimeType: "image/png", sizes: ["512x512"] },
  ],
};

const MANY = "You can read several projects. Call list_projects, then pass `project` to the other tools. get_overview, get_timeseries, and group_requests without `project` cover all of them.";

/** The MCP server with every tool the data allows. */
export function createMcpServer(data: McpDataSource | McpProjects): McpServer {
  const many = isProjects(data) && data.projects.length > 1;
  const server = new McpServer({ ...IDENTITY, version: data.version }, many ? { instructions: MANY } : undefined);
  const src: Source = isProjects(data) ? projectsSource(data) : singleSource(data);
  if (isProjects(data)) registerProjectTools(server, data);
  registerTraceTools(server, src);
  registerFindTools(server, src);
  registerSecurityTools(server, src);
  registerMetricTools(server, src);
  registerSearchTools(server, src);
  registerTagTools(server, src);
  registerOverviewTool(server, src);
  registerTrafficTools(server, src);
  registerProblemTools(server, src);
  registerPageTools(server, src);
  return server;
}

/** Handle one MCP streamable HTTP request in stateless mode, for one data source or several projects. */
export async function handleMcp(data: McpDataSource | McpProjects, req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void> {
  const server = createMcpServer(data);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    void transport.close();
    void server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
