import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { Tracing } from "@/sections/tracing/Tracing";

export const metadata = pageMeta({
  path: "/tracing/",
  title: "Request tracing from the browser click to the SQL",
  description: "WizeLens puts everything one click does on one timeline: the browser fetch, every service, every SQL query, and every call out. Then it points at the problem.",
  image: "tracing",
  imageAlt: "Stop guessing why it's slow. A WizeLens trace: the browser fetch, the server, 15 SQL queries, and three AI calls of 1.7 s each.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Tracing", path: "/tracing/" }]))} />
      <Tracing />
    </>
  );
}
