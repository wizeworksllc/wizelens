import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { InsightsPage } from "@/sections/insights-page/InsightsPage";

export const metadata = pageMeta({
  path: "/insights/",
  title: "Insights: WizeLens finds N+1s, slow queries, and waits",
  description: "WizeLens reads every request for N+1 queries and calls, duplicate and slow queries, and database waits, ranks them by time, and says how to fix them.",
  image: "insights",
  imageAlt: "Eight calls. One would do. Eight calls to the same LinkedIn endpoint, one after another.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Insights", path: "/insights/" }]))} />
      <InsightsPage />
    </>
  );
}
