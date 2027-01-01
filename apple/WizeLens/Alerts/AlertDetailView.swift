import LensKit
import SwiftUI

struct AlertDetailView: View {
    let ref: AlertRef
    var body: some View {
        Live(ref) { try await $0.alert(project: ref.project, rule: ref.rule) } content: { AlertDetailContent(ref: ref, detail: $0) }
            .navigationTitle("Alert").navigationBarTitleDisplayMode(.inline)
    }
}

private struct AlertDetailContent: View {
    let ref: AlertRef
    let detail: AlertDetail
    @Environment(AppModel.self) private var model
    @State private var busy = false

    private var rule: AlertRule { detail.rule }
    private var status: AlertRule.Status { rule.status() }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    status.tag
                    Text(rule.name).font(.title2.bold())
                    Text(rule.text(of: rule.lastValue)).font(.system(size: 44, weight: .semibold, design: .rounded)).foregroundStyle(status == .firing ? Color.lensError : .primary)
                        .accessibilityLabel("Now \(rule.text(of: rule.lastValue))")
                    Text(rule.condition).foregroundStyle(.secondary)
                }
                .padding(.vertical, 6)
                if model.project(ref.project)?.canWrite == true { controls }
            }
            if detail.values.contains(where: { $0.value != nil }) { Section { RuleChart(rule: rule, values: detail.values).frame(height: 200).padding(.vertical, 6) } }
            Section {
                if let project = model.project(ref.project) { Fact("Project", project.name) }
                if let target = rule.target { Fact("Watches", target) }
                if status == .muted, let until = rule.mutedUntilMs {
                    Fact("Muted until", until == AlertRule.mutedForever ? "You unmute it" : Date(ms: until).formatted(date: .abbreviated, time: .shortened))
                }
            }
            if !detail.events.isEmpty { Section("History") { ForEach(detail.events) { EventRow(event: $0) } } }
        }
        .disabled(busy)
    }

    @ViewBuilder private var controls: some View {
        if status == .firing {
            Button("Acknowledge", systemImage: "checkmark") { run { try await $0.acknowledge(project: ref.project, rule: ref.rule) } }.fontWeight(.semibold)
        }
        if status == .muted {
            Button("Unmute", systemImage: "bell") { mute(nil) }
        } else if rule.enabled {
            Menu {
                Button("For 1 hour") { mute(Date.now.addingTimeInterval(3600).ms) }
                Button("For 8 hours") { mute(Date.now.addingTimeInterval(8 * 3600).ms) }
                Button("For 1 day") { mute(Date.now.addingTimeInterval(24 * 3600).ms) }
                Button("Until I unmute") { mute(AlertRule.mutedForever) }
            } label: { Label("Mute", systemImage: "bell.slash").frame(maxWidth: .infinity, alignment: .leading) }
        }
    }

    private func mute(_ until: Double?) { run { try await $0.mute(project: ref.project, rule: ref.rule, untilMs: until) } }

    private func run(_ work: @escaping (LensClient) async throws -> Void) {
        busy = true
        Task { await model.change(work); busy = false }
    }
}

private struct EventRow: View {
    let event: AlertEvent
    private var look: (icon: String, color: Color) {
        switch event.kind {
        case "fired": ("flame.fill", .lensError)
        case "remind": ("bell.badge", .lensError)
        case "resolved": ("checkmark.circle.fill", .lensOK)
        case "ack": ("eye.fill", .lensWarn)
        case "mute": ("bell.slash.fill", .secondary)
        default: ("bell", .secondary)
        }
    }

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(event.message)
                Text(Date(ms: event.timeMs).formatted(date: .abbreviated, time: .shortened)).font(.caption).foregroundStyle(.secondary)
            }
        } icon: { Image(systemName: look.icon).foregroundStyle(look.color) }
        .accessibilityElement(children: .combine)
    }
}
