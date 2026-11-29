import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { SecurityScanningPage } from "@/sections/security-page/SecurityPage";

export const metadata = pageMeta({
  path: "/security-scanning/",
  title: "Security scanning: OWASP Top 10 risks from real traffic",
  description: "WizeLens maps the risks in your real traffic to the OWASP Top 10 and checks every package against OSV: leaked secrets, missing headers, SQL injection, and more.",
  image: "security-scanning",
  imageAlt: "Find what your tests miss. A leaked token, a secret in a URL, and a vulnerable package, each marked Fixed.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Security scanning", path: "/security-scanning/" }]))} />
      <SecurityScanningPage />
    </>
  );
}
