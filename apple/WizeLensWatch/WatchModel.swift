import LensKit
import SwiftUI
@preconcurrency import WatchConnectivity

/// What the watch knows: the sign-in the phone gave it, and every alert and failing check the person can see.
@Observable
final class WatchModel: NSObject {
    static let shared = WatchModel()
    private(set) var client: LensClient?
    private(set) var asking = false
    private(set) var rules: [AlertRule] = []
    private(set) var down: [UptimeCheck] = []
    private(set) var writable: Set<String> = []
    private(set) var loaded = false
    /// Why the newest load or change failed.
    var problem: String?
    private var started = false

    var urgent: [AlertRule] { rules.filter { $0.status() <= .acknowledged } }

    var health: Health {
        if !loaded { return .unknown }
        if !down.isEmpty || rules.contains(where: { $0.status() == .firing }) { return .critical }
        return urgent.isEmpty ? .healthy : .warning
    }

    func start() {
        guard !started else { return }
        started = true
        #if DEBUG
        // Paired simulators often cannot talk to each other, so a session can come from the launch instead (see apple/README.md).
        if let text = ProcessInfo.processInfo.environment["WIZELENS_SESSION"], let s = try? JSONDecoder().decode(Session.self, from: Data(text.utf8)) { SessionStore.save(s) }
        #endif
        client = SessionStore.load().map(LensClient.init)
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    func refresh() async {
        guard let client else { return }
        do {
            let orgs = try await client.me().orgs ?? []
            var (allRules, allDown): ([AlertRule], [UptimeCheck]) = ([], [])
            for org in orgs where !org.projects.isEmpty {
                async let alerts = client.alerts(Scope(orgId: org.id))
                async let uptime = client.uptime(Scope(orgId: org.id))
                allRules += try await alerts.rules
                allDown += try await uptime.checks.filter(\.isDown)
            }
            guard !Task.isCancelled else { return }
            writable = Set(orgs.flatMap(\.projects).filter(\.canWrite).map(\.id))
            (rules, down, problem, loaded) = (allRules.byUrgency(), allDown, nil, true)
        } catch { failed(error) }
    }

    func acknowledge(_ r: AlertRule) async { await change { try await $0.acknowledge(project: r.projectId, rule: r.id) } }
    func muteHour(_ r: AlertRule) async { await change { try await $0.mute(project: r.projectId, rule: r.id, untilMs: Date.now.addingTimeInterval(3600).ms) } }
    func unmute(_ r: AlertRule) async { await change { try await $0.mute(project: r.projectId, rule: r.id, untilMs: nil) } }

    private func change(_ work: (LensClient) async throws -> AlertRule) async {
        guard let client else { return }
        do {
            _ = try await work(client)
            WKInterfaceDevice.current().play(.success)
            await refresh()
        } catch {
            WKInterfaceDevice.current().play(.failure)
            failed(error)
        }
    }

    private func failed(_ error: Error) {
        if error is CancellationError { return }
        if error as? LensError == .signedOut {
            use(nil)
            askPhone()
        } else { problem = error.localizedDescription }
    }

    private func use(_ session: Session?) {
        SessionStore.save(session)
        client = session.map(LensClient.init)
        (rules, down, writable, loaded, problem) = ([], [], [], false, nil)
    }

    /// Ask the phone's app for its sign-in. The system wakes it if the phone is near.
    func askPhone() {
        guard !asking else { return }
        guard WCSession.default.activationState == .activated, WCSession.default.isReachable else { return problem = "Your iPhone is out of reach." }
        (asking, problem) = (true, nil)
        WCSession.default.sendMessage(["want": "session"]) { reply in
            let data = reply["session"] as? Data
            Task { @MainActor in await self.answered(data.flatMap { try? JSONDecoder().decode(Session.self, from: $0) }) }
        } errorHandler: { _ in Task { @MainActor in (self.asking, self.problem) = (false, "Your iPhone did not answer. Open WizeLens there.") } }
    }

    private func answered(_ session: Session?) async {
        asking = false
        guard let session, session != client?.session else { return }
        use(session)
        await refresh()
    }

    private func phoneSaid(signedIn: Bool?) {
        if signedIn == false, client != nil { use(nil) } else if signedIn == true || client == nil { askPhone() }
    }
}

extension WatchModel: WCSessionDelegate {
    nonisolated func session(_ s: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        let signedIn = s.receivedApplicationContext["signedIn"] as? Bool
        Task { @MainActor in self.phoneSaid(signedIn: signedIn) }
    }
    nonisolated func session(_ s: WCSession, didReceiveApplicationContext context: [String: Any]) {
        let signedIn = context["signedIn"] as? Bool
        Task { @MainActor in self.phoneSaid(signedIn: signedIn) }
    }
    nonisolated func sessionReachabilityDidChange(_ s: WCSession) {
        Task { @MainActor in if self.client == nil { self.askPhone() } }
    }
}
