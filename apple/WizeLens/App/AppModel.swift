import LensKit
import SwiftUI

enum AppTab: String { case home, alerts, problems, errors, uptime }

/// An alert rule by its project, as links and notices name it.
struct AlertRef: Hashable { var project: String; var rule: String }

/// The sign-in, what is being looked at, and where the person is.
@Observable
final class AppModel {
    static let shared = AppModel()
    enum Phase { case signedOut, signedIn }

    private(set) var phase: Phase = .signedOut
    private(set) var client: LensClient?
    private(set) var me: Me?
    private(set) var startProblem: String?
    /// Goes up when something changed, so every open screen asks again.
    private(set) var stamp = 0
    /// Words for the one error box.
    var failure: String?
    var firing = 0
    var tab = AppTab.home
    /// The alert the Alerts tab shows, also from a tapped notice.
    var openAlert: AlertRef?

    var scope: Scope? { didSet { Saved.scope = scope } }
    var range: TimeRange = Saved.range { didSet { Saved.range = range } }

    var orgs: [Org] { me?.orgs ?? [] }
    private var projects: [Project] { orgs.flatMap(\.projects) }
    func project(_ id: String?) -> Project? { projects.first { $0.id == id } }

    /// "Shop", or the organization when every project shows.
    var scopeName: String {
        guard let scope else { return "WizeLens" }
        return project(scope.projectId)?.name ?? orgs.first { $0.id == scope.orgId }?.name ?? "WizeLens"
    }

    /// Whether the person may resolve errors in what is shown.
    var canWrite: Bool {
        guard let scope else { return false }
        if let id = scope.projectId { return project(id)?.canWrite == true }
        return orgs.first { $0.id == scope.orgId }?.projects.contains(where: \.canWrite) == true
    }

    // MARK: Signing in and out

    func start() async {
        #if DEBUG
        DebugLaunch.apply()
        #endif
        guard client == nil, let session = SessionStore.load() else { return WatchLink.shared.start() }
        WatchLink.shared.start()
        await use(session)
    }

    func signedIn(_ session: Session) async {
        guard SessionStore.save(session) else { return failure = "This device could not keep the sign-in. Unlock it and try again." }
        await use(session)
        WatchLink.shared.sessionChanged()
    }

    private func use(_ session: Session) async {
        client = LensClient(session)
        phase = .signedIn
        await reloadAccount()
        await Push.shared.refresh()
    }

    func reloadAccount() async {
        guard let client else { return }
        startProblem = nil
        do {
            me = try await client.me()
            scope = fitting(scope ?? Saved.scope)
            if scope == nil { startProblem = "You are not in an organization with a project. Ask your team for an invite, or make one on the web." }
        } catch { report(error, quiet: true) }
    }

    /// The kept choice while it still exists; else the first project.
    private func fitting(_ kept: Scope?) -> Scope? {
        if let kept, let org = orgs.first(where: { $0.id == kept.orgId }), !org.projects.isEmpty {
            if kept.projectId == nil || org.projects.contains(where: { $0.id == kept.projectId }) { return kept }
        }
        guard let org = orgs.first(where: { !$0.projects.isEmpty }) else { return nil }
        return Scope(orgId: org.id, projectId: org.projects.count == 1 ? org.projects[0].id : nil)
    }

    func signOut() async {
        // The session ends on the server too, which also stops its notices. Offline, it ends here only.
        try? await client?.signOut()
        forget()
    }

    private func forget() {
        SessionStore.save(nil)
        (client, me, openAlert, firing, tab, startProblem) = (nil, nil, nil, 0, .home, nil)
        scope = nil
        phase = .signedOut
        Push.shared.signedOut()
        WatchLink.shared.sessionChanged()
    }

    // MARK: Errors and changes

    /// An ended session goes back to sign-in; anything else is said. `quiet` keeps it on the screen that asked.
    func report(_ error: Error, quiet: Bool = false) {
        if error is CancellationError { return }
        if error as? LensError == .signedOut, phase == .signedIn {
            forget()
            failure = "You were signed out. Sign in again to go on."
        } else if quiet { startProblem = error.localizedDescription } else { failure = error.localizedDescription }
    }

    /// Do one change, then let every screen ask again. True when it worked.
    @discardableResult
    func change(_ work: (LensClient) async throws -> Void) async -> Bool {
        guard let client else { return false }
        do {
            try await work(client)
            stamp += 1
            // The list that counts these may be off screen.
            if let scope, let list = try? await client.alerts(scope) { count(list.rules) }
            return true
        } catch {
            report(error)
            return false
        }
    }

    /// The number on the Alerts tab.
    func count(_ rules: [AlertRule]) { firing = rules.filter { $0.status() == .firing }.count }

    func open(_ alert: AlertRef, org: String?) {
        // A notice can come from another organization than the one on screen.
        if let org, scope?.orgId != org || (scope?.projectId != nil && scope?.projectId != alert.project) { scope = Scope(orgId: org) }
        openAlert = alert
        tab = .alerts
        stamp += 1
    }
}

/// Choices kept between launches. Nothing secret: the sign-in is in the keychain.
private enum Saved {
    static var scope: Scope? {
        get { UserDefaults.standard.data(forKey: "scope").flatMap { try? JSONDecoder().decode(Scope.self, from: $0) } }
        set { UserDefaults.standard.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "scope") }
    }
    static var range: TimeRange {
        get { UserDefaults.standard.string(forKey: "range").flatMap(TimeRange.init) ?? .day }
        set { UserDefaults.standard.set(newValue.rawValue, forKey: "range") }
    }
}

#if DEBUG
/// UI tests start from a clean app.
enum DebugLaunch {
    static func apply() {
        guard ProcessInfo.processInfo.arguments.contains("-resetSession") else { return }
        SessionStore.save(nil)
        Saved.scope = nil
    }
}
#endif
