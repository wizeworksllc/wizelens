import Charts
import LensKit
import SwiftUI

/// One bar of a chart over time.
struct Bucket: Identifiable {
    let start: Date
    let end: Date
    var good: Double
    var bad: Double
    var id: Date { start }

    /// Requests with their failed part; or, without `all`, one count that is all failures.
    static func list(starts: [Double], all: [Double?]? = nil, bad: [Double?]) -> [Bucket] {
        let width = starts.count > 1 ? starts[1] - starts[0] : 60_000
        return starts.indices.map { i in
            let b = i < bad.count ? bad[i] ?? 0 : 0
            let a = all.map { i < $0.count ? $0[i] ?? 0 : 0 } ?? b
            return Bucket(start: Date(ms: starts[i]), end: Date(ms: starts[i] + width), good: max(0, a - b), bad: b)
        }
    }
}

/// Counts over time. Touch and drag to read one bar.
struct CountChart: View {
    let buckets: [Bucket]
    /// The name of the good part; nil when there is only the bad one.
    var good: String?
    let bad: String
    @State private var at: Date?

    private var picked: Bucket? { at.flatMap { t in buckets.first { $0.start <= t && t < $0.end } } }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            header.font(.caption).foregroundStyle(.secondary).monospacedDigit()
            Chart(buckets) { b in
                if good != nil {
                    BarMark(x: .value("Time", b.start ..< b.end), y: .value("Count", b.good), width: .ratio(0.75)).foregroundStyle(Color.lensBlue)
                }
                BarMark(x: .value("Time", b.start ..< b.end), y: .value("Count", b.bad), width: .ratio(0.75)).foregroundStyle(Health.critical.color)
                if let picked, picked.id == b.id {
                    RuleMark(x: .value("Time", b.start.addingTimeInterval(b.end.timeIntervalSince(b.start) / 2))).foregroundStyle(.secondary).lineStyle(.init(lineWidth: 1))
                }
            }
            .chartXSelection(value: $at)
            .chartXScale(domain: (buckets.first?.start ?? .now) ... (buckets.last?.end ?? .now))
            .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) { AxisGridLine(); AxisValueLabel() } }
            .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { AxisValueLabel() } }
            .accessibilityLabel(summary)
        }
    }

    @ViewBuilder private var header: some View {
        if let p = picked {
            let counts = [good.map { _ in "\(Format.number(p.good + p.bad)) total" }, "\(Format.number(p.bad)) \(bad.lowercased())"].compactMap { $0 }
            Text("\(p.start.formatted(date: .abbreviated, time: .shortened)) · \(counts.joined(separator: ", "))")
        } else if let good {
            HStack(spacing: 14) { Key(good, .lensBlue); Key(bad, Health.critical.color) }
        } else {
            Text("\(bad) over time")
        }
    }

    private var summary: String {
        let failed = buckets.reduce(0) { $0 + $1.bad }
        let total = buckets.reduce(failed) { $0 + $1.good }
        return good == nil ? "\(bad) over time: \(Format.number(failed))" : "\(Format.number(total)) requests over time, \(Format.number(failed)) failed"
    }
}

private struct Key: View {
    let name: String
    let color: Color
    init(_ name: String, _ color: Color) { (self.name, self.color) = (name, color) }
    var body: some View { HStack(spacing: 5) { RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 9, height: 9); Text(name) } }
}

/// A rule's value over the last day, against the line that makes it fire.
struct RuleChart: View {
    let rule: AlertRule
    let values: [AlertDetail.Point]
    @State private var at: Date?

    private var points: [(time: Date, value: Double)] { values.compactMap { p in p.value.map { (Date(ms: p.timeMs), $0) } } }
    private var picked: (time: Date, value: Double)? { at.flatMap { t in points.min { abs($0.time.timeIntervalSince(t)) < abs($1.time.timeIntervalSince(t)) } } }
    /// How much there is to see: up to a day, less for a new rule.
    private var span: String {
        guard let first = points.first, let last = points.last, last.time > first.time else { return "Newest value" }
        return "Last \(Format.span(last.time.timeIntervalSince(first.time) * 1000))"
    }
    /// "Above normal" has no fixed line to draw.
    private var line: Double? { rule.op == "above_normal" ? nil : rule.threshold }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(picked.map { "\($0.time.formatted(date: .omitted, time: .shortened)) · \(rule.text(of: $0.value))" } ?? span)
                .font(.caption).foregroundStyle(.secondary).monospacedDigit()
            Chart {
                ForEach(points, id: \.time) { LineMark(x: .value("Time", $0.time), y: .value("Value", $0.value)).foregroundStyle(Color.lensBlue).lineStyle(.init(lineWidth: 2)) }
                if let p = picked ?? points.last { PointMark(x: .value("Time", p.time), y: .value("Value", p.value)).foregroundStyle(Color.lensBlue) }
                if let line {
                    RuleMark(y: .value("Limit", line)).foregroundStyle(Health.critical.color).lineStyle(.init(lineWidth: 1, dash: [4, 3]))
                        .annotation(position: .top, alignment: .leading) { Text("Limit \(rule.text(of: line))").font(.caption2).foregroundStyle(.secondary) }
                }
            }
            .chartXSelection(value: $at)
            .chartYScale(domain: .automatic(includesZero: true))
            .chartYAxis { AxisMarks(values: .automatic(desiredCount: 3)) { v in AxisGridLine(); AxisValueLabel { if let d = v.as(Double.self) { Text(rule.text(of: d)) } } } }
            .chartXAxis { AxisMarks(values: .automatic(desiredCount: 4)) { AxisValueLabel() } }
            .accessibilityLabel("Value over the last day, now \(rule.text(of: rule.lastValue))")
        }
    }
}
