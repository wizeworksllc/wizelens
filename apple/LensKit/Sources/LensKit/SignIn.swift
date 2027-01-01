import CryptoKit
import Foundation

/// One sign-in through the dashboard, in a browser sheet. The code that comes back works only with this attempt's verifier (PKCE).
public struct SignInAttempt: Sendable {
    public static let scheme = "wizelens"
    public let server: URL
    public let state: String
    let verifier: String

    public init(server: URL) {
        self.server = server
        state = Self.random()
        verifier = Self.random()
    }

    private static func random() -> String { Data(SymmetricKey(size: .bits256).withUnsafeBytes(Array.init)).base64URL }

    var challenge: String { Data(SHA256.hash(data: Data(verifier.utf8))).base64URL }

    /// The dashboard's approval page. The values ride in the hash, so they reach no server log.
    public func page(device: String) -> URL {
        var q = URLComponents()
        q.queryItems = [.init(name: "challenge", value: challenge), .init(name: "state", value: state), .init(name: "device", value: device)]
        return URL(string: "\(server.absoluteString)/_wizelens/#/app-sign-in?\(q.percentEncodedQuery ?? "")")!
    }

    /// A cloud older than the apps has no approval page: it would open its whole dashboard in the sheet and never come back here.
    public func checkServer() async throws {
        let answer = try await LensClient(Session(server: server, cookie: "")).status("POST", Self.path, body: ["code": "", "verifier": ""])
        guard answer != 404 else { throw LensError.server("\(server.host() ?? "This address") does not work with the app yet. It needs the newest version of WizeLens Cloud.") }
    }

    private static let path = "api/auth/wizelens/app-session"

    /// The code from `wizelens://signed-in?code=…&state=…`; nil when it is not the answer to this attempt.
    func code(from callback: URL) -> String? {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        let value = { (name: String) in items.first { $0.name == name }?.value }
        guard callback.scheme == Self.scheme, value("state") == state, let code = value("code"), !code.isEmpty else { return nil }
        return code
    }

    /// Trade the code for a session.
    public func finish(_ callback: URL) async throws -> Session {
        guard let code = code(from: callback) else { throw LensError.server("That sign-in did not come from this app. Try again.") }
        let (_, response) = try await LensClient(Session(server: server, cookie: "")).raw("POST", Self.path, body: ["code": code, "verifier": verifier])
        guard let cookie = Self.sessionCookie(in: response, for: server) else { throw LensError.server("The cloud did not answer with a sign-in. It may need an update.") }
        return Session(server: server, cookie: cookie)
    }

    static func sessionCookie(in response: HTTPURLResponse, for url: URL) -> String? {
        let header = response.value(forHTTPHeaderField: "Set-Cookie").map { ["Set-Cookie": $0] } ?? [:]
        let cookie = HTTPCookie.cookies(withResponseHeaderFields: header, for: url).first { $0.name.hasSuffix("wizelens.session_token") }
        return cookie.map { "\($0.name)=\($0.value)" }
    }
}

extension Data {
    var base64URL: String {
        base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }
}
