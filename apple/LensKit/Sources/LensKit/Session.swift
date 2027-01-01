import Foundation
import Security

/// A sign-in: the cloud it is on, and the cookie that proves it.
public struct Session: Codable, Sendable, Equatable {
    public var server: URL
    public var cookie: String

    public init(server: URL, cookie: String) {
        self.server = server
        self.cookie = cookie
    }
}

/// The sign-in, in this device's keychain: it is never backed up or synced, and a notification's buttons can read it while the phone is locked.
public enum SessionStore {
    private static var base: [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: "com.wizelens.session", kSecAttrAccount: "current", kSecUseDataProtectionKeychain: true]
    }

    public static func load() -> Session? {
        var item: CFTypeRef?
        let query = base.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }

    @discardableResult
    public static func save(_ session: Session?) -> Bool {
        SecItemDelete(base as CFDictionary)
        guard let session, let data = try? JSONEncoder().encode(session) else { return session == nil }
        let item = base.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 }
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }
}

/// The address a person types for their own cloud.
public enum ServerAddress {
    public static let hosted = URL(string: "https://app.wizelens.com")!

    /// "lens.acme.io" or a full address, as its origin. Plain http only inside the local network. Nil when it is neither.
    public static func parse(_ text: String) -> URL? {
        let raw = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !raw.isEmpty, let c = URLComponents(string: raw.contains("://") ? raw : "https://\(raw)"), let host = c.host, !host.isEmpty, c.user == nil else { return nil }
        guard c.scheme == "https" || (c.scheme == "http" && isLocal(host)) else { return nil }
        var origin = URLComponents()
        (origin.scheme, origin.host, origin.port) = (c.scheme, host.lowercased(), c.port)
        return origin.url
    }

    static func isLocal(_ host: String) -> Bool {
        if host == "localhost" || host.hasSuffix(".local") { return true }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false).map { UInt8($0) }
        guard parts.count == 4, let a = parts[0], let b = parts[1], parts[2] != nil, parts[3] != nil else { return false }
        return a == 10 || a == 127 || (a == 192 && b == 168) || (a == 172 && (16...31).contains(b))
    }
}
