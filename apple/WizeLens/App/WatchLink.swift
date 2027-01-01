import LensKit
@preconcurrency import WatchConnectivity

/// Hands the sign-in to the paired watch when it asks. The kept context says only whether there is one: it is stored in plain files.
final class WatchLink: NSObject, WCSessionDelegate {
    static let shared = WatchLink()
    private var started = false

    func start() {
        guard !started, WCSession.isSupported() else { return }
        started = true
        WCSession.default.delegate = self
        WCSession.default.activate()
    }

    /// Signed in or out: the watch asks again, or forgets.
    func sessionChanged() {
        guard started, WCSession.default.activationState == .activated, WCSession.default.isWatchAppInstalled else { return }
        // The time makes every context new; the same one twice is not delivered.
        try? WCSession.default.updateApplicationContext(["signedIn": SessionStore.load() != nil, "at": Date.now.timeIntervalSince1970])
    }

    nonisolated func session(_ s: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
        Task { @MainActor in self.sessionChanged() }
    }
    nonisolated func sessionWatchStateDidChange(_ s: WCSession) { Task { @MainActor in self.sessionChanged() } }
    nonisolated func sessionDidBecomeInactive(_ s: WCSession) {}
    nonisolated func sessionDidDeactivate(_ s: WCSession) { s.activate() }

    nonisolated func session(_ s: WCSession, didReceiveMessage message: [String: Any], replyHandler reply: @escaping ([String: Any]) -> Void) {
        guard message["want"] as? String == "session", let data = SessionStore.load().flatMap({ try? JSONEncoder().encode($0) }) else { return reply([:]) }
        reply(["session": data])
    }
}
