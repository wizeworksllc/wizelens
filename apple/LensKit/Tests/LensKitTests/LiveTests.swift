import Foundation
import Testing
@testable import LensKit

private let demo = ProcessInfo.processInfo.environment["DEMO_CLOUD"].flatMap(URL.init)

/// Every change the apps make, against a running demo cloud: DEMO_CLOUD=http://localhost:5977 swift test
@Suite(.serialized, .enabled(if: demo != nil))
struct LiveTests {
    private func signedIn() async throws -> (LensClient, Scope, AlertRule) {
        let server = try #require(demo)
        let login = ["email": "demo@wizelens.test", "password": "demo-lantern-orchard"]
        let (_, response) = try await LensClient(Session(server: server, cookie: "")).raw("POST", "api/auth/sign-in/email", body: login)
        let client = LensClient(Session(server: server, cookie: try #require(SignInAttempt.sessionCookie(in: response, for: server))))
        let org = try #require(try await client.me().orgs?.first)
        let scope = Scope(orgId: org.id, projectId: org.projects[0].id)
        return (client, scope, try #require(try await client.alerts(scope).rules.first { $0.name == "Checkout errors" }))
    }

    @Test func mutesUnmutesAndAcknowledges() async throws {
        let (c, _, rule) = try await signedIn()
        let hour = try await c.mute(project: rule.projectId, rule: rule.id, untilMs: Date.now.addingTimeInterval(3600).ms)
        #expect(hour.status() == .muted)
        #expect(try await c.mute(project: rule.projectId, rule: rule.id, untilMs: AlertRule.mutedForever).mutedUntilMs == AlertRule.mutedForever)
        #expect(try await c.mute(project: rule.projectId, rule: rule.id, untilMs: nil).status() != .muted)
        if rule.state == "firing" { #expect(try await c.acknowledge(project: rule.projectId, rule: rule.id).status() == .acknowledged) }
    }

    @Test func resolvesAndReopensAnErrorAndReadsItsTrace() async throws {
        let (c, scope, _) = try await signedIn()
        for s in [scope, Scope(orgId: scope.orgId)] {
            let group = try #require(try await c.errors(s, .day, status: "unresolved").groups.first { $0.type == "TimeoutError" })
            try await c.change(group.key, .resolve, s)
            #expect(try await c.errors(s, .day, status: "resolved").groups.contains { $0.key == group.key })
            try await c.change(group.key, .reopen, s)
            #expect(try await c.errors(s, .day, status: "unresolved", search: "Session store").groups.map(\.key) == [group.key])
            #expect(try await c.trace(group.latest.traceId, s).rows.isEmpty == false)
        }
    }

    @Test func aCloudWithTheApprovalPageIsAccepted() async throws {
        try await SignInAttempt(server: try #require(demo)).checkServer()
    }

    @Test func aSignedOutSessionSaysSo() async throws {
        let (c, scope, _) = try await signedIn()
        try await c.signOut()
        await #expect(throws: LensError.signedOut) { try await c.me() }
        await #expect(throws: LensError.signedOut) { try await c.alerts(scope) }
    }
}
