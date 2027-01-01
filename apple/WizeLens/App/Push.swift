import LensKit
import UIKit
import UserNotifications

/// Alert notices on this device: asking, registering with Apple, and telling the cloud.
@Observable
final class Push {
    static let shared = Push()
    private(set) var settings: PushSettings?
    private(set) var permission: UNAuthorizationStatus = .notDetermined

    /// Offer to turn notices on: this cloud can send them, and the person was not asked yet.
    var shouldOffer: Bool { settings?.available == true && permission == .notDetermined }

    func refresh() async {
        permission = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        settings = try? await AppModel.shared.client?.push()
        // Apple can change the token, so each start registers again; the person's own "off" holds.
        if settings?.available == true, allowed, !UserDefaults.standard.bool(forKey: "pushOff") { UIApplication.shared.registerForRemoteNotifications() }
    }

    var allowed: Bool { permission == .authorized || permission == .provisional }

    func turnOn() async {
        UserDefaults.standard.set(false, forKey: "pushOff")
        do { _ = try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) }
        catch { AppModel.shared.report(error) }
        await refresh()
    }

    func turnOff() async {
        UserDefaults.standard.set(true, forKey: "pushOff")
        await save { try await $0.stopPush() }
    }

    func set(project: String, on: Bool) async { await save { try await $0.setPush(project: project, on: on) } }

    private func save(_ work: (LensClient) async throws -> PushSettings) async {
        guard let client = AppModel.shared.client else { return }
        do { settings = try await work(client) } catch { AppModel.shared.report(error) }
    }

    func got(token: Data) async {
        let hex = token.map { String(format: "%02x", $0) }.joined()
        #if DEBUG
        let sandbox = true
        #else
        let sandbox = false
        #endif
        await save { try await $0.registerPush(token: hex, sandbox: sandbox) }
    }

    func signedOut() {
        settings = nil
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
}

/// Apple's callbacks. Acknowledge and Mute on a notice work from the lock screen and the watch, without opening the app.
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    private static let (ack, mute) = ("ACKNOWLEDGE", "MUTE_HOUR")

    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let center = UNUserNotificationCenter.current()
        center.delegate = self
        // Changing an alert needs an unlocked device.
        let actions = [
            UNNotificationAction(identifier: Self.ack, title: "Acknowledge", options: .authenticationRequired, icon: .init(systemImageName: "checkmark")),
            UNNotificationAction(identifier: Self.mute, title: "Mute for 1 hour", options: .authenticationRequired, icon: .init(systemImageName: "bell.slash")),
        ]
        center.setNotificationCategories([.init(identifier: "ALERT_FIRING", actions: actions, intentIdentifiers: [])])
        WatchLink.shared.start()
        return true
    }

    func application(_ app: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken token: Data) {
        Task { await Push.shared.got(token: token) }
    }

    func application(_ app: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("Apple gave no device token:", error.localizedDescription)
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent n: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive r: UNNotificationResponse) async {
        let info = r.notification.request.content.userInfo["wizelens"] as? [String: String] ?? [:]
        guard let project = info["projectId"], let rule = info["ruleId"] else { return }
        await handle(r.actionIdentifier, AlertRef(project: project, rule: rule), org: info["orgId"])
    }

    private func handle(_ action: String, _ alert: AlertRef, org: String?) async {
        guard action == Self.ack || action == Self.mute else {
            if action == UNNotificationDefaultActionIdentifier { AppModel.shared.open(alert, org: org) }
            return
        }
        guard let session = SessionStore.load() else { return await tell("Open WizeLens and sign in again.") }
        let client = LensClient(session)
        do {
            if action == Self.ack { try await client.acknowledge(project: alert.project, rule: alert.rule) }
            else { try await client.mute(project: alert.project, rule: alert.rule, untilMs: Date.now.addingTimeInterval(3600).ms) }
        } catch { await tell(error.localizedDescription) }
    }

    /// The app is not on screen, so a failed button says so with a notice of its own.
    private func tell(_ why: String) async {
        let note = UNMutableNotificationContent()
        (note.title, note.body) = ("The alert was not changed", why)
        try? await UNUserNotificationCenter.current().add(.init(identifier: UUID().uuidString, content: note, trigger: nil))
    }
}
