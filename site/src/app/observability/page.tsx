import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { ObservabilityPage } from "@/sections/observability-page/ObservabilityPage";

export const metadata = pageMeta({
  path: "/observability/",
  title: "Observability: errors, logs, metrics, and uptime",
  description: "WizeLens keeps errors, logs, metrics, hosts, Kubernetes, and uptime checks next to the traces they came from, from the browser to the database.",
  image: "observability",
  imageAlt: "Your users' browsers write logs too. A log line from a user's browser, linked to its page view.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Observability", path: "/observability/" }]))} />
      <ObservabilityPage />
    </>
  );
}
