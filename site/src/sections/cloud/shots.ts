// Real screens from WizeWorks' own cloud organization, Nov 2026. Names and emails are blurred.
import type { Shot } from "@/sections/feature/types";

export const SERVICES_SHOT: Shot = {
  src: "/shots/cloud/services.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/services",
  alt: "The WizeLens Services page with All projects picked: 23 services, 6 databases, 177,795 requests in 7 days, a 0.01% error rate. The list of 57 names each service with its project: WizeWorks, sparx, AGCONN, Piggles, RocketEase.",
  source: ["WizeWorks · cloud", "all 9 projects, last 7 days"],
  caption: "Each row names its project. The totals at the top add up across all nine, and two services that run slower than they should say Degraded.",
  focus: { x: 0.58, y: 0.72, scale: 1.2, ring: [17.7, 41.5, 80.6, 57.5], tag: "Nine projects, one list" },
};

export const BILLING_SHOT: Shot = {
  src: "/shots/cloud/billing.webp", width: 2880, height: 2200,
  bar: "app.wizelens.com/_wizelens/#/organization/billing",
  alt: "The WizeLens Billing page: 216 GB used in November 2026, 229 GB projected by month end, a bar for each day. Below it, the Free, Team, Business, and Enterprise plans.",
  source: ["WizeWorks · cloud", "November 2026"],
  caption: "Our own month: 216 GB from nine products, on course for 229 GB. Every plan below has unlimited users.",
  focus: { x: 0.58, y: 0.38, scale: 1.2, ring: [17.7, 22.5, 80.6, 31], tag: "One number: gigabytes" },
};
