import Foundation

/// Encodes an id into one path part.
private func part(_ id: String) -> String { id.addingPercentEncoding(withAllowedCharacters: .alphanumerics.union(.init(charactersIn: "-_"))) ?? id }

/// Every call the apps make, by name.
extension LensClient {
    public func me() async throws -> Me {
        let me: Me = try await get("api/me")
        // This route answers 200 to everyone, signed in or not.
        guard me.signedIn else { throw LensError.signedOut }
        return me
    }

    public func signOut() async throws { let _: Ignored = try await send("POST", "api/auth/sign-out") }

    private func listPath(_ s: Scope, _ name: String) -> String {
        s.projectId.map { "api/projects/\(part($0))/\(name)" } ?? "api/orgs/\(part(s.orgId))/\(name)"
    }

    public func alerts(_ s: Scope) async throws -> AlertList { try await get(listPath(s, "alerts")) }
    public func uptime(_ s: Scope) async throws -> UptimeList { try await get(listPath(s, "uptime")) }

    private func rulePath(_ project: String, _ rule: String) -> String { "api/projects/\(part(project))/alerts/\(part(rule))" }

    public func alert(project: String, rule: String) async throws -> AlertDetail { try await get(rulePath(project, rule)) }

    /// Reminders stop until it resolves.
    @discardableResult
    public func acknowledge(project: String, rule: String) async throws -> AlertRule { try await send("POST", "\(rulePath(project, rule))/ack") }

    /// Mute until a time; nil unmutes.
    @discardableResult
    public func mute(project: String, rule: String, untilMs: Double?) async throws -> AlertRule {
        let until: any Sendable = untilMs.map { $0 == AlertRule.mutedForever ? -1 : $0.rounded() } ?? NSNull()
        return try await send("POST", "\(rulePath(project, rule))/mute", body: ["untilMs": until])
    }

    private func model<T: Decodable>(_ page: String, _ s: Scope, _ range: TimeRange, _ params: [String: String] = [:]) async throws -> T {
        try await get("api/models/\(page)", s.query.merging(params) { $1 }.merging(["range": range.rawValue]) { $1 })
    }

    public func overview(_ s: Scope, _ range: TimeRange) async throws -> Overview { try await model("overview", s, range) }

    public func errors(_ s: Scope, _ range: TimeRange, status: String, search: String = "", page: Int = 1) async throws -> ErrorList {
        try await model("errors", s, range, ["status": status, "q": search, "page": String(page)])
    }

    public func error(_ key: String, _ s: Scope, _ range: TimeRange) async throws -> ErrorDetail { try await model("error", s, range, ["group": key]) }

    /// Resolve, ignore, or reopen an error group.
    public func change(_ key: String, _ action: IssueAction, _ s: Scope) async throws {
        let _: Ignored = try await send("POST", listPath(s, "issues"), body: ["kind": "error", "key": key, "action": action.rawValue])
    }

    public func problems(_ s: Scope, _ range: TimeRange) async throws -> ProblemList { try await model("problems", s, range) }
    public func problem(_ id: String, _ s: Scope, _ range: TimeRange) async throws -> Problem? {
        let list: ProblemList = try await model("problems", s, range, ["problem": id])
        return list.selected
    }

    public func trace(_ id: String, _ s: Scope) async throws -> Trace { try await get("api/traces/\(part(id))", s.query) }

    public func push() async throws -> PushSettings { try await get("api/me/push") }
    @discardableResult
    public func registerPush(token: String, sandbox: Bool) async throws -> PushSettings { try await send("PUT", "api/me/push", body: ["token": token, "sandbox": sandbox]) }
    public func stopPush() async throws -> PushSettings { try await send("DELETE", "api/me/push") }
    public func setPush(project: String, on: Bool) async throws -> PushSettings {
        try await send("PATCH", "api/me/push", body: ["projects": [["projectId": project, "on": on] as [String: any Sendable]]])
    }
    public func testPush() async throws -> Bool {
        let r: [String: Bool] = try await send("POST", "api/me/push/test")
        return r["sent"] == true
    }
}

/// An answer nobody reads.
struct Ignored: Decodable { init(from decoder: Decoder) throws {} }
