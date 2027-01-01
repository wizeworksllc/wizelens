import Foundation
import Testing
@testable import LensKit

/// Answers a real cloud gave (apple/scripts/demo-cloud.mjs), so a changed field fails here first.
private func fixture<T: Decodable>(_ name: String) throws -> T {
    let url = try #require(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
    return try JSONDecoder().decode(T.self, from: Data(contentsOf: url))
}

private let cloud = URL(string: "https://app.wizelens.com")!

@Test func readsEveryPageOfARealCloud() throws {
    let me: Me = try fixture("me")
    #expect(me.orgs?.first?.projects.first?.canWrite == true)
    let alerts: AlertList = try fixture("org-alerts")
    #expect(alerts.rules.byUrgency().first?.name == "Checkout errors")
    let alert: AlertDetail = try fixture("alert")
    #expect(alert.values.isEmpty == false)
    let overview: Overview = try fixture("overview")
    #expect(overview.activity.starts.count == overview.activity.requests.count)
    let errors: ErrorList = try fixture("errors")
    #expect(errors.issues[errors.groups[0].key]?.status == "unresolved")
    let error: ErrorDetail = try fixture("error")
    #expect(error.group?.latest.stack?.contains("payments.ts") == true)
    let problems: ProblemList = try fixture("problems")
    #expect(problems.baseline.learning)
    let uptime: UptimeList = try fixture("uptime")
    #expect(uptime.checks.filter(\.isDown).map(\.name) == ["Partner API"])
    let push: PushSettings = try fixture("push")
    #expect(push.projects.first?.on == true)
}

@Test func readsAProblemWithItsCauseAndAnomalies() throws {
    let json = """
    {"id":"a","title":"p95 duration above normal on pay","metric":"p95_ms","metrics":["p95_ms"],"worst":null,"startMs":1,"endMs":2,"ongoing":true,
     "services":[{"row":"api:pay","name":"pay","kind":"api"}],"anomalyCount":1,
     "anomalies":[{"metric":"p95_ms","row":"api:pay","name":"pay","kind":"api","endpoint":null,"startMs":1,"endMs":2,"ongoing":true,"peak":{"value":900,"normal":120,"upper":200}}],
     "cause":{"kind":"release","service":"pay","version":"2.0","atMs":1},"causes":[{"kind":"release","service":"pay","version":"2.0","atMs":1}]}
    """
    let p = try JSONDecoder().decode(Problem.self, from: Data(json.utf8))
    #expect(p.cause?.text == "pay 2.0 was released as it started.")
    #expect(p.anomalies[0].text(of: 900) == "900 ms")
}

@Test func saysWhereARuleStands() throws {
    let list: AlertList = try fixture("org-alerts")
    var rule = try #require(list.rules.first { $0.name == "Checkout errors" })
    let now = Date(ms: 1_000_000)
    #expect(rule.status(now: now) == .firing)
    #expect(rule.condition.hasPrefix("Error rate above 5% over 15"))
    #expect(rule.target == "shop-api · POST /checkout")
    rule.ackMs = 1
    #expect(rule.status(now: now) == .acknowledged)
    rule.mutedUntilMs = 1_000_001
    #expect(rule.status(now: now) == .muted)
    rule.mutedUntilMs = 999_999
    #expect(rule.status(now: now) == .acknowledged)
    rule.enabled = false
    #expect(rule.status(now: now) == .off)
}

@Test func takesOnlySafeServerAddresses() {
    #expect(ServerAddress.parse(" lens.Acme.io ")?.absoluteString == "https://lens.acme.io")
    #expect(ServerAddress.parse("https://lens.acme.io:8443/_wizelens/#/x")?.absoluteString == "https://lens.acme.io:8443")
    #expect(ServerAddress.parse("http://localhost:5970")?.absoluteString == "http://localhost:5970")
    #expect(ServerAddress.parse("http://192.168.1.20:5970") != nil)
    for bad in ["", "http://lens.acme.io", "http://192.168.evil.com", "http://10.0.0.1.evil.com", "ftp://x.io", "https://me:pw@x.io"] {
        #expect(ServerAddress.parse(bad) == nil, "\(bad)")
    }
}

@Test func signInTakesOnlyItsOwnAnswer() {
    let a = SignInAttempt(server: cloud)
    #expect(a.challenge.count == 43 && a.verifier.count == 43)
    let page = a.page(device: "iPhone").absoluteString
    #expect(page.hasPrefix("https://app.wizelens.com/_wizelens/#/app-sign-in?challenge=\(a.challenge)"))
    #expect(!page.contains(a.verifier))
    #expect(a.code(from: URL(string: "wizelens://signed-in?code=abc&state=\(a.state)")!) == "abc")
    #expect(a.code(from: URL(string: "wizelens://signed-in?code=abc&state=other")!) == nil)
    #expect(a.code(from: URL(string: "https://signed-in?code=abc&state=\(a.state)")!) == nil)
}

@Test func keepsTheSessionCookieAsSent() {
    let header = "__Secure-wizelens.session_token=abc.d%2Be%3D; Max-Age=1209600; Path=/_wizelens; HttpOnly; Secure; SameSite=Lax"
    let r = HTTPURLResponse(url: cloud, statusCode: 200, httpVersion: nil, headerFields: ["Set-Cookie": header])!
    #expect(SignInAttempt.sessionCookie(in: r, for: cloud) == "__Secure-wizelens.session_token=abc.d%2Be%3D")
}

@Test func buildsCallsTheCloudAccepts() throws {
    let c = LensClient(Session(server: cloud, cookie: "k=v"))
    let get = try c.request("GET", "api/models/error", query: ["group": "a|b+c &d"], body: nil)
    #expect(get.url?.absoluteString == "https://app.wizelens.com/_wizelens/api/models/error?group=a%7Cb%2Bc%20%26d")
    #expect(get.value(forHTTPHeaderField: "Cookie") == "k=v")
    let post = try c.request("POST", "api/x", query: [:], body: nil)
    #expect(post.value(forHTTPHeaderField: "X-WizeLens-Client") == "dashboard")
    #expect(post.value(forHTTPHeaderField: "Origin") == "https://app.wizelens.com")
}

@Test func ordersSpansAsATreeAndSurvivesALoop() throws {
    let trace: Trace = try fixture("trace")
    #expect(trace.rows.map(\.depth) == [0, 1])
    var broken = trace
    broken.spans[0].parentSpanId = "missing"
    #expect(broken.rows.count == trace.spans.count)
}

@Test func writesNumbersShort() {
    #expect(Format.duration(0.42) == "0.4 ms")
    #expect(Format.duration(1378) == "1.38 s")
    #expect(Format.percent(55.5555) == "55.6%")
    #expect(Format.number(4003) == "4,003")
}
