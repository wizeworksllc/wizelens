import type { Headline } from "@wizeworks/lens-core/internal";
import type { DigestData } from "../notify/digest-data.js";
import type { EmailContent } from "./content.js";
import { digest, type DigestProject } from "./emails-digest.js";

const h = (value: number, previous: number): Headline => ({ value, previous, change: previous ? ((value - previous) / previous) * 100 : null, series: [] });

const data = (requests: [number, number], errorRate: [number, number], p95Ms: number, more: Partial<DigestData> = {}): DigestData => ({
  empty: false,
  requests: h(...requests),
  errorRate: h(...errorRate),
  p95Ms,
  errors: [],
  slowest: [{ endpoint: "GET /", p95Ms: p95Ms * 2, count: Math.round(requests[0] / 4) }],
  insights: [],
  alerts: [],
  ...more,
});

const SHOP = data([318_400, 296_100], [1.6, 1.1], 398, {
  alerts: [{ name: "Checkout errors", count: 2 }],
  errors: [
    { type: "TimeoutError", message: "payments-api did not answer in 5000 ms", count: 3870 },
    { type: "TypeError", message: "Cannot read properties of null (reading 'total')", count: 912 },
  ],
  slowest: [
    { endpoint: "POST /checkout", p95Ms: 1840, count: 20_300 },
    { endpoint: "GET /orders/:id", p95Ms: 620, count: 64_100 },
  ],
  insights: [{ title: "N+1 query: SELECT * FROM order_items WHERE order_id = ?", occurrences: 64_100 }],
});
const BILLING = data([142_800, 139_200], [1.9, 1.3], 840, { errors: [{ type: "UniqueViolation", message: "duplicate key value violates unique constraint", count: 2104 }] });
const DOCS = data([61_200, 57_900], [0, 0], 43);
const ROUTES = data([41_900, 43_300], [0.8, 0.9], 960, { insights: [{ title: "N+1 query: SELECT * FROM stops WHERE route_id = ?", occurrences: 5310 }] });

/** A week with two projects in trouble (Monday's email, with the last day in it), and a calm day. */
export function digestSamples(app: string, stop: string): Record<string, EmailContent> {
  const p = (name: string, d: DigestData): DigestProject => ({ id: name, name, url: `${app}/#/?project=${name}`, data: d });
  const common = { quiet: ["blog"], short: [], total: 5, links: { app: `${app}/`, stop } };
  const day = [p("shop", data([48_210, 45_480], [1.2, 1.1], 412)), p("billing", data([21_904, 21_270], [2.4, 1.6], 890)), p("docs", data([9120, 8770], [0, 0], 41))];
  return {
    "digest-weekly": digest({ ...common, period: "weekly", projects: [p("shop", SHOP), p("billing", BILLING), p("docs", DOCS), p("routes", ROUTES)], day }),
    "digest-daily": digest({ ...common, period: "daily", projects: [p("docs", DOCS), p("routes", ROUTES)], total: 3 }),
    "digest-daily-look": digest({ ...common, period: "daily", projects: [...day, p("routes", ROUTES)] }),
  };
}
