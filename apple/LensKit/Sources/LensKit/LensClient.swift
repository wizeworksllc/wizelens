import Foundation

public enum LensError: LocalizedError, Equatable {
    /// The session ended: signed out elsewhere, or 14 days without use.
    case signedOut
    case offline
    case server(String)

    public var errorDescription: String? {
        switch self {
        case .signedOut: "You are signed out."
        case .offline: "Could not reach WizeLens. Check your connection."
        case .server(let message): message
        }
    }
}

/// Calls to one cloud with one sign-in.
public struct LensClient: Sendable {
    public let session: Session
    private static let http: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.timeoutIntervalForRequest = 20
        return URLSession(configuration: c, delegate: NoRedirects(), delegateQueue: nil)
    }()

    public init(_ session: Session) { self.session = session }

    /// "WizeLens/1.0 (iPhone; iOS 27.3)": how the sign-in shows in the account's list of devices.
    static let userAgent: String = {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "1.0"
        let os = ProcessInfo.processInfo.operatingSystemVersion
        #if os(watchOS)
        let device = "Apple Watch; watchOS"
        #else
        let device = "\(isPad ? "iPad" : "iPhone"); iOS"
        #endif
        return "WizeLens/\(version) (\(device) \(os.majorVersion).\(os.minorVersion))"
    }()

    /// From the model's name ("iPad16,3"), as UIDevice answers only on the main thread.
    private static var isPad: Bool {
        if let simulated = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] { return simulated.hasPrefix("iPad") }
        var info = utsname()
        uname(&info)
        return withUnsafeBytes(of: &info.machine) { $0.starts(with: Array("iPad".utf8)) }
    }

    public func get<T: Decodable>(_ path: String, _ query: [String: String] = [:]) async throws -> T {
        try Self.decode(await raw("GET", path, query: query).0)
    }

    @discardableResult
    public func send<T: Decodable>(_ method: String, _ path: String, body: [String: any Sendable] = [:]) async throws -> T {
        try Self.decode(await raw(method, path, body: body).0)
    }

    static func decode<T: Decodable>(_ data: Data) throws -> T {
        do { return try JSONDecoder().decode(T.self, from: data) }
        catch { throw LensError.server("This cloud sent an answer the app does not understand. One of them may need an update.") }
    }

    /// Only how a call was answered.
    func status(_ method: String, _ path: String, body: [String: any Sendable]) async throws -> Int {
        do {
            let (_, response) = try await Self.http.data(for: request(method, path, query: [:], body: body))
            return (response as? HTTPURLResponse)?.statusCode ?? 0
        } catch is URLError { throw LensError.offline }
    }

    func raw(_ method: String, _ path: String, query: [String: String] = [:], body: [String: any Sendable]? = nil) async throws -> (Data, HTTPURLResponse) {
        let (data, response): (Data, URLResponse)
        do { (data, response) = try await Self.http.data(for: request(method, path, query: query, body: body)) }
        catch let e as URLError where e.code == .cancelled { throw CancellationError() }
        catch is URLError { throw LensError.offline }
        guard let http = response as? HTTPURLResponse else { throw LensError.offline }
        if (200..<300).contains(http.statusCode) { return (data, http) }
        let said = try? JSONDecoder().decode([String: Said].self, from: data)
        let message = said?["error"]?.text ?? said?["message"]?.text
        if http.statusCode == 401, !session.cookie.isEmpty { throw LensError.signedOut }
        throw LensError.server(message ?? "WizeLens answered with an error (\(http.statusCode)). Try again in a moment.")
    }

    func request(_ method: String, _ path: String, query: [String: String], body: [String: any Sendable]?) throws -> URLRequest {
        var url = URLComponents(string: "\(session.server.absoluteString)/_wizelens/\(path)")!
        if !query.isEmpty {
            // URLComponents leaves "+" as it is, and servers read that as a space.
            let q = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            url.queryItems = q
            url.percentEncodedQuery = url.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        }
        var r = URLRequest(url: url.url!)
        r.httpMethod = method
        r.setValue(Self.userAgent, forHTTPHeaderField: "User-Agent")
        if !session.cookie.isEmpty { r.setValue(session.cookie, forHTTPHeaderField: "Cookie") }
        if method != "GET" {
            r.setValue("dashboard", forHTTPHeaderField: "X-WizeLens-Client")
            r.setValue(session.server.absoluteString, forHTTPHeaderField: "Origin")
            r.setValue("application/json", forHTTPHeaderField: "Content-Type")
            r.httpBody = try JSONSerialization.data(withJSONObject: body ?? [:])
        }
        return r
    }
}

/// An error body's field: words, or something else to skip.
private struct Said: Decodable {
    let text: String?
    init(from decoder: Decoder) throws { text = try? decoder.singleValueContainer().decode(String.self) }
}

/// The API never redirects, so a redirect is not followed: the sign-in would go along to another address.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest) async -> URLRequest? { nil }
}
