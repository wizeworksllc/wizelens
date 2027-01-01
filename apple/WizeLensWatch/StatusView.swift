import LensKit
import SwiftUI

/// The lens and what needs a person, then every other rule.
struct StatusView: View {
    @Environment(WatchModel.self) private var model

    private var headline: String {
        if !model.loaded { return model.problem == nil ? "Looking…" : "No answer" }
        let firing = model.rules.filter { $0.status() == .firing }.count
        if firing > 0 { return "\(firing) alert\(firing == 1 ? "" : "s") firing" }
        if !model.down.isEmpty { return "\(model.down.count) check\(model.down.count == 1 ? "" : "s") down" }
        return model.urgent.isEmpty ? "All quiet" : "Someone is on it"
    }

    var body: some View {
        List {
            HStack(spacing: 12) {
                LensMark(health: model.health).frame(width: 44)
                Text(headline).font(.headline)
            }
            .listRowBackground(Color.clear).accessibilityElement(children: .combine)
            if let problem = model.problem { Text(problem).font(.footnote).foregroundStyle(.secondary) }
            ForEach(model.urgent) { row($0) }
            ForEach(model.down) { check in
                VStack(alignment: .leading, spacing: 2) {
                    Text(check.name).font(.headline)
                    Label("Down", systemImage: "xmark.octagon.fill").font(.footnote.weight(.semibold)).foregroundStyle(Color.lensError)
                    Text(check.lastError ?? check.url).font(.footnote).foregroundStyle(.secondary).lineLimit(3)
                }
                .accessibilityElement(children: .combine)
            }
            let rest = model.rules.filter { $0.status() > .acknowledged }
            if !rest.isEmpty { Section("Other rules") { ForEach(rest) { row($0) } } }
        }
        .navigationTitle("WizeLens")
        .refreshable { await model.refresh() }
        .navigationDestination(for: String.self) { RuleView(id: $0) }
    }

    private func row(_ rule: AlertRule) -> some View {
        NavigationLink(value: rule.id) {
            VStack(alignment: .leading, spacing: 2) {
                Text(rule.name).font(.headline)
                StatusLabel(status: rule.status(), value: rule.text(of: rule.lastValue))
                if let project = rule.project { Text(project).font(.footnote).foregroundStyle(.secondary) }
            }
            .accessibilityElement(children: .combine)
        }
    }
}

private struct StatusLabel: View {
    let status: AlertRule.Status
    let value: String

    private var look: (word: String, icon: String, color: Color) {
        switch status {
        case .firing: ("Firing", "flame.fill", .lensError)
        case .acknowledged: ("Acknowledged", "eye.fill", .lensWarn)
        case .muted: ("Muted", "bell.slash.fill", .secondary)
        case .ok: ("OK", "checkmark.circle.fill", .lensOK)
        case .off: ("Off", "pause.circle", .secondary)
        }
    }

    var body: some View {
        Label("\(look.word) · \(value)", systemImage: look.icon).font(.footnote.weight(.semibold)).foregroundStyle(look.color)
    }
}

private struct RuleView: View {
    let id: String
    @Environment(WatchModel.self) private var model
    @State private var busy = false

    var body: some View {
        if let rule = model.rules.first(where: { $0.id == id }) { content(rule) }
        else { Text("This alert is gone.").foregroundStyle(.secondary) }
    }

    private func content(_ rule: AlertRule) -> some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 8) {
                Text(rule.name).font(.headline)
                Text(rule.text(of: rule.lastValue)).font(.system(.largeTitle, design: .rounded).weight(.semibold)).foregroundStyle(rule.status() == .firing ? Color.lensError : .primary)
                Text([rule.condition, rule.target, rule.project].compactMap { $0 }.joined(separator: "\n")).font(.footnote).foregroundStyle(.secondary)
                if let problem = model.problem { Text(problem).font(.footnote).foregroundStyle(Color.lensWarn) }
                if model.writable.contains(rule.projectId) { controls(rule).disabled(busy) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    @ViewBuilder private func controls(_ rule: AlertRule) -> some View {
        if rule.status() == .firing { Button("Acknowledge", systemImage: "checkmark") { run { await model.acknowledge(rule) } }.buttonStyle(.borderedProminent) }
        if rule.status() == .muted { Button("Unmute", systemImage: "bell") { run { await model.unmute(rule) } } }
        else if rule.enabled { Button("Mute for 1 hour", systemImage: "bell.slash") { run { await model.muteHour(rule) } } }
    }

    private func run(_ work: @escaping () async -> Void) {
        busy = true
        Task { await work(); busy = false }
    }
}
