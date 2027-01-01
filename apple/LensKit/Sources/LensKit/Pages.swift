import Foundation

/// A number with the same number in the period before, and its shape over time.
public struct Headline: Codable, Sendable {
    public var value: Double?
    /// Percent against the period before; nil when there was none.
    public var change: Double?
    public var series: [Double?]
}

/// `GET api/models/overview`.
public struct Overview: Codable, Sendable {
    public var empty: Bool
    public var headlines: Headlines
    public var activity: Activity
    public var services: [Service]
    public var freshErrors: [FreshError]
    public var apdex: Apdex?

    public struct Headlines: Codable, Sendable {
        public var total: Headline
        public var avgDuration: Headline
        public var errorRate: Headline
    }
    public struct Activity: Codable, Sendable {
        public var starts: [Double]
        public var requests: [Double?]
        public var errors: [Double?]
    }
    public struct Service: Codable, Sendable, Identifiable {
        public var key: String
        public var name: String
        public var kind: String
        public var status: String
        public var requests: Double
        public var errorRate: Double
        public var p95Ms: Double?
        public var id: String { key }
    }
    public struct FreshError: Codable, Sendable, Identifiable {
        public var group: ErrorGroup
        public var why: String
        public var id: String { group.key }
    }
    public struct Apdex: Codable, Sendable { public var score: Double? }
}

public struct ErrorGroup: Codable, Sendable, Identifiable {
    public var key: String
    public var type: String
    public var message: String
    public var service: String
    public var endpoint: String
    public var count: Double
    public var firstSeenMs: Double
    public var lastSeenMs: Double
    public var critical: Bool
    public var latest: Latest
    public var id: String { key }

    public struct Latest: Codable, Sendable {
        public var traceId: String
        public var stack: String?
        public var release: String?
    }
}

public struct Issue: Codable, Sendable {
    public var status: String
    public var firstSeenMs: Double
    public var isNew: Bool
}

public enum IssueAction: String, Sendable { case resolve, ignore, reopen }

/// `GET api/models/errors`.
public struct ErrorList: Codable, Sendable {
    public var groups: [ErrorGroup]
    public var groupCount: Int
    public var page: Int
    public var size: Int
    public var issues: [String: Issue]
}

/// `GET api/models/error`.
public struct ErrorDetail: Codable, Sendable {
    public var group: ErrorGroup?
    public var starts: [Double]
    public var chart: Chart
    public var endpoints: [Count]
    public var traces: [TraceRow]
    public var issue: Issue?
    public var users: Users

    public struct Chart: Codable, Sendable { public var count: [Double?] }
    public struct Count: Codable, Sendable { public var endpoint: String; public var count: Double }
    public struct Users: Codable, Sendable { public var count: Int }
    public struct TraceRow: Codable, Sendable, Identifiable {
        public var traceId: String
        public var path: String
        public var durationMs: Double
        public var startMs: Double
        public var id: String { traceId }
    }
}

/// `GET api/models/problems`.
public struct ProblemList: Codable, Sendable {
    public var problems: [Problem]
    public var total: Int
    public var baseline: Baseline
    public var selected: Problem?
    public struct Baseline: Codable, Sendable { public var learning: Bool }
}

/// Services above their normal at the same time, with a suspected cause.
public struct Problem: Codable, Sendable, Identifiable {
    public var id: String
    public var title: String
    public var startMs: Double
    public var endMs: Double
    public var ongoing: Bool
    public var services: [Service]
    public var anomalies: [Anomaly]
    public var anomalyCount: Int
    public var cause: Cause?
    public var causes: [Cause]

    public struct Service: Codable, Sendable, Identifiable {
        public var row: String
        public var name: String
        public var id: String { row }
    }
    public struct Anomaly: Codable, Sendable {
        public var metric: String
        public var name: String
        public var endpoint: String?
        public var startMs: Double
        public var endMs: Double
        public var peak: Peak
        public var metricLabel: String { ["error_rate": "Error rate", "p95_ms": "p95 duration", "requests": "Traffic"][metric] ?? metric }
        public func text(of v: Double) -> String {
            metric == "error_rate" ? Format.percent(v) : metric == "p95_ms" ? Format.duration(v) : Format.number(v)
        }
    }
    public struct Peak: Codable, Sendable { public var value: Double; public var normal: Double }

    public struct Cause: Codable, Sendable {
        public var kind: String
        public var service: String?
        public var version: String?
        public var type: String?
        public var message: String?
        public var database: String?
        public var query: String?

        public var text: String {
            switch kind {
            case "release": "\(service ?? "A service") \(version ?? "") was released as it started."
            case "error": "A new error in \(service ?? "a service"): \([type, message].compactMap { $0 }.joined(separator: ": "))"
            case "query": "A query on \(database ?? "the database") is above normal: \(query ?? "")"
            default: "\(service ?? "A service"), further down the calls, is above normal too."
            }
        }
    }
}

/// `GET api/orgs/:org/uptime` and `GET api/projects/:project/uptime`.
public struct UptimeList: Codable, Sendable {
    public var checks: [UptimeCheck]
    public var incidents: [Incident]

    public struct Incident: Codable, Sendable, Identifiable {
        public var id: String
        public var checkId: String
        public var checkName: String
        public var startMs: Double
        /// Nil while it is still down.
        public var endMs: Double?
        public var reason: String
    }
}

public struct UptimeCheck: Codable, Sendable, Identifiable {
    public var id: String
    public var projectId: String?
    public var project: String?
    public var name: String
    public var url: String
    public var intervalMin: Int
    public var enabled: Bool
    public var state: String
    public var lastRunMs: Double?
    public var lastDurationMs: Double?
    public var lastStatus: Int?
    public var lastError: String?
    public var tlsExpiresMs: Double?
    public var uptime: [String: Double?]
    public var isDown: Bool { enabled && state == "down" }
}

/// `GET api/traces/:id`.
public struct Trace: Codable, Sendable {
    public var traceId: String
    public var rootName: String
    public var service: String
    public var startMs: Double
    public var durationMs: Double
    public var status: String
    public var spans: [Span]

    public struct Span: Codable, Sendable, Identifiable {
        public var spanId: String
        public var parentSpanId: String?
        public var name: String
        public var category: String?
        public var service: String
        public var startMs: Double
        public var durationMs: Double
        public var status: String
        public var statusMessage: String?
        public var id: String { spanId }
    }

    /// Spans as a tree, parents first, each with how deep it is. A span whose parent is missing starts its own branch.
    public var rows: [(span: Span, depth: Int)] {
        let known = Set(spans.map(\.spanId))
        let children = Dictionary(grouping: spans.sorted { $0.startMs < $1.startMs }) { s in
            s.parentSpanId.flatMap { known.contains($0) && $0 != s.spanId ? $0 : nil } ?? ""
        }
        var out: [(Span, Int)] = []
        var seen = Set<String>()
        var stack = (children[""] ?? []).reversed().map { ($0, 0) }
        while let (span, depth) = stack.popLast() {
            guard seen.insert(span.spanId).inserted else { continue }
            out.append((span, depth))
            stack.append(contentsOf: (children[span.spanId] ?? []).reversed().map { ($0, depth + 1) })
        }
        return out
    }
}
