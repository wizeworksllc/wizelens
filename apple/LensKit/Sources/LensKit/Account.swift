import Foundation

/// `GET api/me`: who is signed in, and what they can see.
public struct Me: Codable, Sendable, Equatable {
    public var signedIn: Bool
    public var user: User?
    public var orgs: [Org]?

    public struct User: Codable, Sendable, Equatable {
        public var id: String
        public var email: String
        public var name: String
    }
}

public struct Org: Codable, Sendable, Equatable, Identifiable {
    public var id: String
    public var name: String
    public var role: String
    public var projects: [Project]
}

public struct Project: Codable, Sendable, Equatable, Identifiable, Hashable {
    public var id: String
    public var orgId: String
    public var name: String
    /// The person's role on this project.
    public var role: String?

    /// Viewers read; everyone else can also acknowledge, mute, and resolve.
    public var canWrite: Bool { role != nil && role != "viewer" }
}

/// What the screens show: one project, or every project of an organization.
public struct Scope: Codable, Sendable, Equatable, Hashable {
    public var orgId: String
    /// Nil for all projects.
    public var projectId: String?

    public init(orgId: String, projectId: String? = nil) {
        self.orgId = orgId
        self.projectId = projectId
    }

    /// The query every data route takes.
    public var query: [String: String] {
        projectId.map { ["project": $0] } ?? ["project": "all", "org": orgId]
    }
}

public enum TimeRange: String, CaseIterable, Codable, Sendable, Identifiable {
    case hour = "1h", sixHours = "6h", day = "24h", week = "7d", month = "30d"
    public var id: String { rawValue }
    public var label: String {
        switch self {
        case .hour: "Last hour"
        case .sixHours: "Last 6 hours"
        case .day: "Last 24 hours"
        case .week: "Last 7 days"
        case .month: "Last 30 days"
        }
    }
}

/// `GET api/me/push`: notices on this device.
public struct PushSettings: Codable, Sendable, Equatable {
    /// False when this cloud has no APNs key.
    public var available: Bool
    public var registered: Bool
    public var projects: [Item]

    public struct Item: Codable, Sendable, Equatable, Identifiable {
        public var projectId: String
        public var project: String
        public var org: String
        public var on: Bool
        public var id: String { projectId }
    }
}
