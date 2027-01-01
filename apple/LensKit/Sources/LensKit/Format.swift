import Foundation

extension Date {
    public init(ms: Double) { self.init(timeIntervalSince1970: ms / 1000) }
    public var ms: Double { timeIntervalSince1970 * 1000 }
}

/// Numbers and times as the dashboard writes them, in the person's own locale.
public enum Format {
    public static func number(_ v: Double) -> String {
        if abs(v) >= 10_000 { return v.formatted(.number.notation(.compactName).precision(.significantDigits(1...3))) }
        return v.formatted(.number.precision(.fractionLength(0...(abs(v) < 10 ? 2 : abs(v) < 100 ? 1 : 0))))
    }

    /// From a percent, such as 55.6.
    public static func percent(_ v: Double, digits: Int? = nil) -> String {
        (v / 100).formatted(.percent.precision(.fractionLength(0...(digits ?? (abs(v) < 10 ? 2 : 1)))))
    }

    public static func duration(_ ms: Double) -> String {
        if ms < 1 { return "\(ms.formatted(.number.precision(.fractionLength(0...1)))) ms" }
        if ms < 1000 { return "\(Int(ms.rounded())) ms" }
        if ms < 60_000 { return "\((ms / 1000).formatted(.number.precision(.fractionLength(0...2)))) s" }
        return span(ms)
    }

    /// A stretch of time in its two largest parts: "2 hr, 5 min".
    public static func span(_ ms: Double) -> String {
        Duration.milliseconds(Int64(max(0, ms))).formatted(.units(allowed: [.days, .hours, .minutes, .seconds], width: .abbreviated, maximumUnitCount: 2))
    }

    static func window(_ ms: Double) -> String {
        Duration.milliseconds(Int64(ms)).formatted(.units(allowed: [.days, .hours, .minutes], width: .abbreviated, maximumUnitCount: 1))
    }

    public static func ago(_ ms: Double, now: Date = .now) -> String {
        let d = Date(ms: ms)
        return now.timeIntervalSince(d) < 45 ? "just now" : d.formatted(.relative(presentation: .numeric, unitsStyle: .abbreviated))
    }
}
