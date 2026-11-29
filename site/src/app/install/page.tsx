import { JsonLd } from "@/components/seo/JsonLd";
import { breadcrumbs, graph } from "@/lib/schema";
import { pageMeta } from "@/lib/seo";
import { InstallPage } from "@/sections/install-page/InstallPage";

export const metadata = pageMeta({
  path: "/install/",
  title: "Install WizeLens: your first trace in five minutes",
  description: "Add a package and two lines, run your app, and open /_wizelens. No account, no collector, no agent. On while you build, quiet in production.",
  image: "install",
  imageAlt: "Your first trace in five minutes. Program.cs: AddWizeLens and UseWizeLens.",
});

export default function Page() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs([{ name: "WizeLens", path: "/" }, { name: "Install", path: "/install/" }]))} />
      <InstallPage />
    </>
  );
}
