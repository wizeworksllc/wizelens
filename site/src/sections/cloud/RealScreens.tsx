import type { ReactNode } from "react";
import { Head } from "@/sections/feature/Parts";
import { Shot } from "@/sections/feature/Shot";
import { BILLING_SHOT, SERVICES_SHOT } from "./shots";

function Band({ paper, title, lede, children }: { paper?: boolean; title: string; lede: ReactNode; children: ReactNode }) {
  return (
    <section className={`wl-section${paper ? " wl-paper" : ""}`}>
      <div className="wl-wrap">
        <Head title={title}>{lede}</Head>
        {children}
      </div>
    </section>
  );
}

// The team side as it runs today: WizeWorks' own organization, nine products on one cloud.
export function RealScreens() {
  return (
    <>
      <Band paper title="Every product we make, on one screen." lede="WizeWorks runs its own nine products on WizeLens Cloud. Pick All projects, and every service from all nine shows on one list, with its traffic, errors, and p95.">
        <Shot shot={SERVICES_SHOT} />
      </Band>
      <Band title="A bill you can read." lede="You pay for the data your apps send, counted in gigabytes. People, seats, and AI access cost nothing. The chart shows each day, and where the month will end.">
        <Shot shot={BILLING_SHOT} />
      </Band>
    </>
  );
}
