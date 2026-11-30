import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { Free } from "@/sections/free/Free";

export const metadata = pageMeta({
  path: "/free/",
  title: "Free tracing: open source or WizeLens Cloud Free",
  description: "The add-ons, dashboard, and hub are MIT licensed and run with no account. WizeLens Cloud Free has 10 GB a month, 14 days of history, and unlimited users.",
  image: "free",
  imageAlt: "Free, and it stays free. Inside your app, the local hub, or WizeLens Cloud Free: $0 each.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Free", path: "/free/" }]))} />
      <Free />
    </>
  );
}
