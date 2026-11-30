// The words and screenshots of /security-scanning. Rules from content/docs/security.md; screens from RocketEase production, Nov 29 2026.
import type { Shot } from "@/sections/feature/types";

export const FIXED_SHOT: Shot = {
  src: "/shots/security/fixed.webp", width: 2880, height: 1950,
  bar: "app.wizelens.com/_wizelens/#/security?status=resolved",
  alt: "The WizeLens Security page for RocketEase, filtered to Fixed: 17 risks, each with a green Fixed badge. The open panel shows a High risk, a signed token written to span data on GET /m/, with its evidence, why it matters, how to fix it, and a link to an example trace.",
  source: ["RocketEase · production", "the evening of Nov 29, 2026"],
  caption: "17 risks WizeLens found in RocketEase, our own social media app, each one fixed and marked Fixed. The panel shows what it said about the worst one: the evidence, why it matters, and the steps to fix it.",
  focus: { x: 0.842, y: 0.71, scale: 1.6, ring: [70.2, 55, 28, 34.8], tag: "Why it matters, and how to fix it" },
};

export const BEFORE_SHOT: Shot = {
  src: "/shots/security/before.webp", width: 2880, height: 2600,
  bar: "app.wizelens.com/_wizelens/#/security",
  alt: "The WizeLens Security page for RocketEase that morning: 31 risks, 8 of them High, 14 under A03 Software Supply Chain Failures. The list starts with a signed token written to span data, then fast-uri 3.1.6 with 7 advisories, postcss 8.4.31 with 4, and source-map-js 1.2.1 with 1.",
  source: ["RocketEase · production", "the morning of Nov 29, 2026"],
  caption: "The same app that morning: 31 risks, 8 of them High. Each package row names its advisories and the version that fixes them.",
  focus: { x: 0.578, y: 0.85, scale: 1.2, ring: [17.7, 70, 80.3, 29.8], tag: "A leaked token and three packages" },
};

export type Fix = { title: string; body: string; code?: string };

export const FIXES: Fix[] = [
  { title: "A token in a link", body: "Media links carried a signed token, and traces kept it. RocketEase stopped tracing those links, and WizeLens now hides tokens in span names too." },
  { title: "Meta's secret proof", body: "Every Graph call put {code} in its URL. The calls now send it in the body, the way Meta's own docs show.", code: "appsecret_proof" },
  { title: "Missing headers", body: "No page had a content security policy. Both apps now send a strict one, with HSTS, nosniff, and a framing rule." },
  { title: "15 packages", body: "fast-uri, postcss, qs, hono, and 11 more had published advisories. All 15 moved to a fixed version the same day." },
];

export type Rule = { owasp: string; risk: string; sees: string };

export const RULES: Rule[] = [
  { owasp: "A01", risk: "Open admin route", sees: "A route with an admin, internal, or management segment answered 2xx with no user, no Authorization, no cookie, and no API key." },
  { owasp: "A01", risk: "SSRF", sees: "An outgoing call's host or URL came from a value in the request." },
  { owasp: "A02", risk: "Missing headers", sees: "A 2xx answer without X-Content-Type-Options, HTML without a CSP or framing rule, or HTTPS without HSTS." },
  { owasp: "A02", risk: "Version header", sees: "X-Powered-By, X-AspNet-Version, or a Server header with a version number." },
  { owasp: "A02", risk: "Loose CORS", sees: "Any origin allowed with credentials, or the null origin allowed." },
  { owasp: "A02", risk: "Exposed path", sees: "/.env, /.git/, /actuator/env, /debug/pprof, server-status, and similar answered 2xx." },
  { owasp: "A03", risk: "Vulnerable package", sees: "A package a service runs has a published advisory on OSV." },
  { owasp: "A04", risk: "Cookie flags", sees: "A cookie without Secure over HTTPS or with SameSite=None, or a session cookie without HttpOnly." },
  { owasp: "A04", risk: "Plain HTTP", sees: "An outgoing call to a public host over http://." },
  { owasp: "A04", risk: "Secret in URL", sees: "A token, password, API key, or other secret key in a URL query." },
  { owasp: "A05", risk: "SQL injection", sees: "A value from the request appears as a literal inside the SQL text." },
  { owasp: "A07", risk: "Sign-in guessing", sees: "10 or more failed sign-ins from one address on one endpoint. It says so when no 429 was seen." },
  { owasp: "A09", risk: "Secret leak", sees: "A JWT, cloud or API key, private key, or card number in logs, span data, or an answer." },
  { owasp: "A10", risk: "Stack trace", sees: "A 4xx or 5xx answer whose body holds a stack trace." },
];

export const HIDDEN: Fix[] = [
  { title: "Typed markers", body: "A JWT, a signed ticket, a cloud key, or a card number becomes a marker such as {code} before anything is stored.", code: "[redacted:jwt]" },
  { title: "Email addresses", body: "Hidden in log lines, error messages, SQL values, and headers. Only the user you set yourself stays readable." },
  { title: "Keys stay, values go", body: "A cookie keeps its name and flags, and a URL keeps its keys. The cookie and URL rules still work on what is left." },
  { title: "Span names too", body: "A path that carries a token, or a name with a query, is cleaned the same way, so the name of a request never carries its secret." },
];

export const LOOP: Fix[] = [
  { title: "Mark fixed", body: "Close a risk when the code changes. If it shows up again, it opens again as Regressed." },
  { title: "Dismiss", body: "Hide a risk you accept for 1 hour, 1 day, 1 week, or for good." },
  { title: "New in a release", body: "Pick a service and a version to see only the risks that release brought in." },
  { title: "Alerts and agents", body: "The New security risks alert fires when a risk appears. Agents ask for the list with {code}.", code: "find_security_issues" },
];
