import Foundation

/// `GET api/orgs/:org/alerts` and `GET api/projects/:project/alerts`.
public struct AlertList: Codable, Sendable {
    public var rules: [AlertRule]
    public var events: [AlertEvent]
}

/// `GET api/projects/:project/alerts/:id`.
public struct AlertDetail: Codable, Sendable {
    public var rule: AlertRule
    public var events: [AlertEvent]
    public var values: [Point]

    public struct Point: Codable, Sendable, Identifiable {
        public var timeMs: Double
        public var value: Double?
        public var id: Double { timeMs }
    }
}

public struct AlertEvent: Codable, Sendable, Identifiable {
    public var id: String
    public var ruleId: String
    public var ruleName: String
    public var kind: String
    public var message: String
    public var timeMs: Double
    public var projectId: String?
    public var project: String?
}

public struct AlertRule: Codable, Sendable, Identifiable, Equatable {
    public var id: String
    public var projectId: String
    /// The project's name, in lists across projects.
    public var project: String?
    public var name: String
    public var metric: String
    public var metricName: String?
    public var op: String
    public var threshold: Double
    public var windowMs: Double
    public var service: String?
    public var endpoint: String?
    public var enabled: Bool
    public var state: String
    public var lastValue: Double?
    public var mutedUntilMs: Double?
    public var ackMs: Double?
    public var lastNotifiedMs: Double?

    /// The server's "until I unmute".
    public static let mutedForever: Double = 8_640_000_000_000_000

    public enum Status: Int, Sendable, Comparable {
        case firing, acknowledged, muted, ok, off
        public static func < (a: Status, b: Status) -> Bool { a.rawValue < b.rawValue }
    }

    public func status(now: Date = .now) -> Status {
        if !enabled { return .off }
        if let until = mutedUntilMs, until > now.ms { return .muted }
        if state == "firing" { return ackMs == nil ? .firing : .acknowledged }
        return .ok
    }

    /// Unit after a value: "%" and "ms" for the metrics that have one.
    var unit: String {
        switch metric {
        case "error_rate": "%"
        case "p95_ms", "avg_ms": "ms"
        case "slo": "×"
        default: ""
        }
    }

    public func text(of value: Double?) -> String {
        guard let value else { return "No data" }
        switch unit {
        case "%": return Format.percent(value)
        case "ms": return Format.duration(value)
        default: return Format.number(value) + unit
        }
    }

    var metricLabel: String {
        switch metric {
        case "error_rate": "Error rate"
        case "p95_ms": "p95 duration"
        case "avg_ms": "Average duration"
        case "requests": "Requests"
        case "new_errors": "New error types"
        case "slow_queries": "Slow queries"
        case "log_count": "Log lines"
        case "new_security_risks": "New security risks"
        case "uptime_failing": "Uptime checks failing"
        case "not_sending": "Services not sending"
        case "slo": "Error budget burn rate"
        case "metric": metricName ?? "Metric"
        default: metric
        }
    }

    /// "Error rate above 5% over 15 min".
    public var condition: String {
        let over = "over \(Format.window(windowMs))"
        if op == "above_normal" { return "\(metricLabel) above normal \(over)" }
        let words = [">": "above", ">=": "at or above", "<": "below", "<=": "at or below"][op] ?? op
        return "\(metricLabel) \(words) \(text(of: threshold)) \(over)"
    }

    /// The service and endpoint it watches, or nil for all of them.
    public var target: String? {
        let parts = [service, endpoint].compactMap { $0 }.filter { !$0.isEmpty }
        return parts.isEmpty ? nil : parts.joined(separator: " · ")
    }
}

extension [AlertRule] {
    /// What needs a person first, then by name.
    public func byUrgency(now: Date = .now) -> [AlertRule] {
        sorted { ($0.status(now: now), $0.name.lowercased()) < ($1.status(now: now), $1.name.lowercased()) }
    }
}
