import LensKit
import SwiftUI

struct Card<Content: View>: View {
    var title: String?
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let title { Text(title).font(.headline).padding(.leading, 4) }
            VStack(alignment: .leading, spacing: 0) { content }
                .padding(16).frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 20))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Rows with a line between them.
struct Rows<Item: Identifiable, Row: View>: View {
    let items: [Item]
    @ViewBuilder let row: (Item) -> Row

    var body: some View {
        ForEach(items) { item in
            row(item).frame(maxWidth: .infinity, alignment: .leading)
            if item.id != items.last?.id { Divider().padding(.vertical, 12) }
        }
    }
}

struct NeedsYou: View {
    let alerts: [AlertRule]
    let down: [UptimeCheck]
    @Environment(AppModel.self) private var model

    var body: some View {
        Card(title: "Needs you") {
            Rows(items: alerts) { rule in
                NavigationLink(value: Place.alert(.init(project: rule.projectId, rule: rule.id))) { AlertRow(rule: rule) }.buttonStyle(.plain)
            }
            if !alerts.isEmpty, !down.isEmpty { Divider().padding(.vertical, 12) }
            Rows(items: down) { check in
                Button { model.tab = .uptime } label: { CheckRow(check: check) }.buttonStyle(.plain)
            }
        }
    }
}

struct Numbers: View {
    let overview: Overview

    var body: some View {
        let h = overview.headlines
        Card(title: "Requests") {
            LazyVGrid(columns: [.init(.adaptive(minimum: 130), alignment: .leading)], alignment: .leading, spacing: 16) {
                Tile(name: "Requests", value: h.total.value.map(Format.number), change: h.total.change, worseUp: nil)
                Tile(name: "Error rate", value: h.errorRate.value.map { Format.percent($0) }, change: h.errorRate.change, worseUp: true)
                Tile(name: "Average", value: h.avgDuration.value.map(Format.duration), change: h.avgDuration.change, worseUp: true)
                if let score = overview.apdex?.score { Tile(name: "Apdex", value: score.formatted(.number.precision(.fractionLength(2))), change: nil, worseUp: nil) }
            }
            .padding(.bottom, 20)
            CountChart(buckets: Bucket.list(starts: overview.activity.starts, all: overview.activity.requests, bad: overview.activity.errors), good: "OK", bad: "Failed").frame(height: 190)
        }
    }
}

private struct Tile: View {
    let name: String
    let value: String?
    let change: Double?
    /// Whether going up is bad; nil when neither way is.
    let worseUp: Bool?

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name).font(.subheadline).foregroundStyle(.secondary)
            Text(value ?? "–").font(.title2.weight(.semibold))
            if let change, abs(change) >= 1 {
                Label(Format.percent(abs(change), digits: 0), systemImage: change > 0 ? "arrow.up.right" : "arrow.down.right")
                    .font(.caption.weight(.medium)).foregroundStyle(color(change))
                    .accessibilityLabel("\(change > 0 ? "Up" : "Down") \(Format.percent(abs(change), digits: 0)) from the period before")
            }
        }
        .accessibilityElement(children: .combine)
    }

    private func color(_ change: Double) -> Color {
        guard let worseUp else { return .secondary }
        return (change > 0) == worseUp ? .lensError : .lensOK
    }
}

struct FreshErrors: View {
    let rows: [Overview.FreshError]
    var body: some View {
        Card(title: "New errors") {
            Rows(items: rows) { row in
                NavigationLink(value: Place.error(row.group.key)) { ErrorRow(group: row.group, tag: row.why == "regressed" ? .regressed : .new) }.buttonStyle(.plain)
            }
        }
    }
}

struct ServicesCard: View {
    let services: [Overview.Service]
    var body: some View {
        Card(title: "Busiest services") {
            Rows(items: services) { s in
                HStack(alignment: .firstTextBaseline) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.name).font(.body.weight(.medium))
                        Text("\(Format.number(s.requests)) \(s.kind == "database" ? "queries" : "calls")").font(.subheadline).foregroundStyle(.secondary)
                    }
                    Spacer()
                    VStack(alignment: .trailing, spacing: 2) {
                        Text(s.p95Ms.map { "p95 \(Format.duration($0))" } ?? "–")
                        Text("\(Format.percent(s.errorRate)) errors").foregroundStyle(s.errorRate >= 5 ? Color.lensError : .secondary)
                    }
                    .font(.subheadline).monospacedDigit()
                }
                .accessibilityElement(children: .combine)
            }
        }
    }
}
