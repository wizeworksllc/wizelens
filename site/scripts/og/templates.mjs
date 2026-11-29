// One layout per kind of page. Each mixes the brand type with a real piece of the product.
import { C, frame, sub, title } from "./parts.mjs";
import { h } from "./render.mjs";
import { codeCard, hudCard, traceRows } from "./widgets.mjs";

const box = (style, ...kids) => h("div", { style: { display: "flex", ...style } }, ...kids);

export function home() {
  return frame({ dark: false, path: "", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 540 },
      title("See what matters.", 104, false, 540),
      sub("Every request, from the click in React to the SQL, across every service.", false, 500)),
    hudCard()) });
}

export function stack(s) {
  return frame({ dark: true, path: `/${s.slug}/`, children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title(`${s.headline[0]} ${s.headline[1]}`, 64, true, 500), sub(s.facts.map((f) => `${f.value} ${f.label}`).slice(0, 2).join(" · "), true, 500, 24)),
    traceRows(s.rows.slice(0, 6), s.scale, 470, 200)) });
}

export function doc({ title: t, description, path, code, file, suffix = "Docs" }) {
  const big = t.length > 22 ? 70 : 88;
  const left = box({ flexDirection: "column", width: code ? 500 : 960 }, title(t, big, false, code ? 500 : 960), sub(description, false, code ? 480 : 900, 26));
  return frame({ dark: false, path, suffix, children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" }, left, code ? codeCard(code, file, 520, 7) : null) });
}

export function story() {
  const rows = [
    { label: "React app", start: 0, dur: 305, kind: "net" }, { label: "gateway", start: 4, dur: 270, kind: "server" },
    { label: "orders", start: 40, dur: 60, kind: "server" }, { label: "SQL", start: 50, dur: 30, kind: "db" },
    { label: "queue", start: 120, dur: 8, kind: "msg" }, { label: "billing", start: 130, dur: 90, kind: "server" },
  ];
  return frame({ dark: true, path: "/story/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Glimpse, rebuilt.", 96, true, 500), sub("The bar at the bottom of the page, back for how we build today.", true, 470, 26)),
    traceRows(rows, 310, 490, 140)) });
}

export function changelog(releases) {
  const chip = (r, i) => box({ alignItems: "center", gap: 16, padding: "18px 24px", borderRadius: 16, background: C.white, border: `1px solid ${C.line}` },
    box({ width: 14, height: 14, borderRadius: 7, background: i === 0 ? C.green : C.blue }),
    box({ fontFamily: "Mono", fontSize: 23, fontWeight: 700, width: 230, whiteSpace: "nowrap" }, r.version),
    box({ fontSize: 20, color: C.fg2, whiteSpace: "nowrap" }, r.title || "on main now"));
  return frame({ dark: false, path: "/changelog/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 430 }, title("Changelog.", 80, false, 430), sub("Every change, newest first.", false, 400, 26)),
    box({ flexDirection: "column", gap: 12, width: 520 }, ...releases.slice(0, 4).map(chip))) });
}

// The RocketEase trace from the page: most of the time is the three AI calls.
export function tracing() {
  const rows = [
    { label: "fetch /create", start: 0, dur: 1980, kind: "net" }, { label: "POST /create", start: 50, dur: 1880, kind: "server" },
    { label: "15 SQL queries", start: 120, dur: 146, kind: "db" }, { label: "AI call 1", start: 270, dur: 1730, kind: "log" },
    { label: "AI call 2", start: 270, dur: 1690, kind: "log" }, { label: "AI call 3", start: 270, dur: 1710, kind: "log" },
  ];
  return frame({ dark: true, path: "/tracing/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Stop guessing why it’s slow.", 84, true, 500), sub("One click on one timeline, from the browser to the SQL.", true, 470, 26)),
    traceRows(rows, 2000, 490, 190)) });
}

// The LinkedIn N+1 from the page: eight calls to the same endpoint, each after the last.
export function insights() {
  const calls = [[909, 185], [1094, 125], [1219, 117], [1336, 228], [1564, 195], [1759, 183], [1942, 110], [2052, 223]];
  const rows = [{ label: "POST /accounts", start: 0, dur: 2360, kind: "server" }, ...calls.map(([start, dur]) => ({ label: "GET /organizations", start, dur, kind: "net" }))];
  return frame({ dark: true, path: "/insights/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Eight calls. One would do.", 84, true, 500), sub("WizeLens finds it, ranks it, and says how to fix it.", true, 470, 26)),
    traceRows(rows, 2360, 520, 220)) });
}

// The log line from the page: a browser error that links to its page view.
export function observability() {
  const line = (lvl, c, svc, msg, req) => box({ flexDirection: "column", gap: 6, padding: "16px 20px", borderRadius: 16, background: C.white, color: C.charcoal },
    box({ alignItems: "center", gap: 10, fontSize: 17 }, box({ padding: "2px 10px", borderRadius: 8, background: c, color: C.white, fontWeight: 700 }, lvl), box({ color: C.slate }, svc)),
    box({ fontSize: 20, fontWeight: 700 }, msg), box({ fontSize: 17, color: req.startsWith("Outside") ? C.slate : C.blue }, req));
  return frame({ dark: true, path: "/observability/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Your users’ browsers write logs too.", 76, true, 500), sub("Errors, logs, metrics, hosts, and uptime, next to their traces.", true, 470, 26)),
    box({ flexDirection: "column", gap: 14, width: 500 },
      line("Error", C.red, "Web App · browser", "Server Action was not found on the server", "pageview /app/{}/create"),
      line("Info", C.slate, "rocketease-worker", "job done: insights.ingest", "Outside a request"))) });
}

// The real session from the page: one question, three read-only calls.
export function ai() {
  const call = (t) => box({ alignItems: "center", gap: 12, padding: "14px 18px", borderRadius: 14, border: "1px solid #3a3a3a", fontFamily: "Mono", fontSize: 21 },
    box({ width: 14, height: 14, borderRadius: 7, background: C.green }), t);
  return frame({ dark: true, path: "/ai/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Ask your agent what broke.", 84, true, 500), sub("Read-only MCP for Claude and any agent, with every call audited.", true, 470, 26)),
    box({ flexDirection: "column", gap: 12, width: 480 },
      box({ alignSelf: "flex-end", padding: "14px 20px", borderRadius: 18, background: C.blue, color: C.white, fontSize: 21 }, "What should I fix first this week?"),
      call("get_overview"), call("find_n_plus_one"), call("get_trace"))) });
}

// Three of the RocketEase risks from the page, each marked Fixed.
export function securityScanning() {
  const risk = (sev, c, title, rule) => box({ alignItems: "center", gap: 14, padding: "16px 20px", borderRadius: 16, background: C.white, color: C.charcoal },
    box({ padding: "2px 10px", borderRadius: 8, background: c, color: C.white, fontSize: 17, fontWeight: 700 }, sev),
    box({ flexDirection: "column", flex: 1 }, box({ fontSize: 20, fontWeight: 700 }, title), box({ fontSize: 16, color: C.slate, marginTop: 2 }, rule)),
    box({ padding: "2px 10px", borderRadius: 8, border: `1px solid ${C.green}`, color: C.green, fontSize: 16, fontWeight: 700 }, "Fixed"));
  return frame({ dark: true, path: "/security-scanning/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 480 }, title("Find what your tests miss.", 84, true, 480), sub("OWASP Top 10 risks from real traffic, and every package checked against OSV.", true, 460, 24)),
    box({ flexDirection: "column", gap: 12, width: 520 },
      risk("High", C.red, "A secret was written where it is kept", "A09 · Secret leak"),
      risk("Medium", "#b45309", "A secret is sent in the URL", "A04 · Secret in URL"),
      risk("High", C.red, "A package has a known vulnerability", "A03 · Vulnerable package"))) });
}

export function install() {
  const code = "using WizeLens;\n\nbuilder.Services.AddWizeLens();\nvar app = builder.Build();\napp.UseWizeLens();";
  return frame({ dark: false, path: "/install/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 500 }, title("Your first trace in five minutes.", 80, false, 500), sub("A package and two lines. No account, no collector.", false, 470, 26)),
    codeCard(code, "Program.cs", 520, 6)) });
}

export function free() {
  const way = (name, note) => box({ alignItems: "center", justifyContent: "space-between", padding: "20px 26px", borderRadius: 18, background: C.white, border: `1px solid ${C.line}` },
    box({ flexDirection: "column" }, box({ fontSize: 25, fontWeight: 700 }, name), box({ fontSize: 19, color: C.slate, marginTop: 4 }, note)),
    box({ fontSize: 40, fontWeight: 700, letterSpacing: -1.5, color: C.blue }, "$0"));
  return frame({ dark: false, path: "/free/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 480 }, title("Free, and it stays free.", 88, false, 480), sub("Open source under MIT. No account needed.", false, 450, 26)),
    box({ flexDirection: "column", gap: 14, width: 500 }, way("Inside your app", "24 hours"), way("The local hub", "7 days"), way("WizeLens Cloud Free", "10 GB a month, 14 days"))) });
}

export function cloud() {
  const role = (r, c) => box({ alignItems: "center", gap: 10, padding: "10px 16px", borderRadius: 999, background: C.night2, fontSize: 20 }, box({ width: 30, height: 30, borderRadius: 15, background: c }), r);
  return frame({ dark: true, path: "/cloud/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 520 }, title("The same lens, for the team.", 84, true, 520), sub("Roles, alerts, share links, and up to 400 days of history. Hosted, or on your own Postgres.", true, 500, 24)),
    box({ flexDirection: "column", gap: 16, width: 470 },
      box({ alignItems: "center", gap: 14, padding: "20px 24px", borderRadius: 18, background: C.white, color: C.charcoal },
        box({ width: 14, height: 14, borderRadius: 7, background: C.red }),
        box({ flexDirection: "column" }, box({ fontSize: 23, fontWeight: 700 }, "Error rate is 3.4% (above 2%)"), box({ fontSize: 18, color: C.slate, marginTop: 4 }, "orders-api · production · sent to Slack"))),
      box({ flexWrap: "wrap", gap: 10 }, role("Owner", C.nightFg), role("Admin", C.blue), role("Member", "#0b7a68"), role("Viewer", C.slate)))) });
}

export function pricing() {
  const plan = (name, price, gb, pick) => box({ flexDirection: "column", gap: 4, width: 178, padding: pick ? "16px 18px" : "18px 20px", borderRadius: 18, background: C.white, border: `${pick ? 3 : 1}px solid ${pick ? C.blue : C.line}` },
    box({ fontSize: 20, color: C.slate }, name), box({ fontSize: 38, fontWeight: 700, letterSpacing: -1.5 }, price), box({ fontSize: 18, color: C.fg2 }, gb));
  return frame({ dark: false, path: "/pricing/", children: box({ width: "100%", justifyContent: "space-between", alignItems: "center" },
    box({ flexDirection: "column", width: 440 }, title("Pay for data. Not for people.", 76, false, 440), sub("Unlimited users and MCP on every plan. Free to self-host.", false, 420, 24)),
    box({ flexWrap: "wrap", gap: 14, width: 460 }, plan("Free", "$0", "10 GB a month"), plan("Team", "$29", "50 GB a month", true), plan("Business", "$99", "150 GB, SSO"), plan("Enterprise", "Custom", "Up to 400 days"))) });
}
