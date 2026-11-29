import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { AiPage } from "@/sections/ai-page/AiPage";

export const metadata = pageMeta({
  path: "/ai/",
  title: "AI access: Claude and any MCP client, read-only",
  description: "Claude, Cursor, and any MCP client read your traces, errors, logs, and metrics at mcp.wizelens.com: read-only, only the projects you pick, every call audited.",
  image: "ai",
  imageAlt: "Ask your agent what broke. One question and three read-only calls: get_overview, find_n_plus_one, get_trace.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "AI access", path: "/ai/" }]))} />
      <AiPage />
    </>
  );
}
