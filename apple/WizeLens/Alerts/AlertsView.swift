import LensKit
import SwiftUI

struct AlertsView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        NavigationSplitView {
            Live(model.scope, load: load) { rules in
                if rules.isEmpty { Empty(title: "No alert rules", icon: "bell", text: "Make a rule on the web, and it shows here.") } else { list(rules) }
            }
            .navigationTitle("Alerts").chrome(ranged: false)
        } detail: {
            if let ref = model.openAlert {
                NavigationStack { AlertDetailView(ref: ref).places() }.id(ref)
            } else { Empty(title: "Pick an alert", icon: "bell", text: "Its history and controls show here.") }
        }
        .navigationSplitViewStyle(.balanced)
    }

    private func load(_ c: LensClient) async throws -> [AlertRule] {
        guard let scope = model.scope else { throw CancellationError() }
        let rules = try await c.alerts(scope).rules.byUrgency()
        model.count(rules)
        return rules
    }

    private func list(_ rules: [AlertRule]) -> some View {
        @Bindable var model = model
        let urgent = rules.filter { $0.status() <= .acknowledged }
        let rest = rules.filter { $0.status() > .acknowledged }
        return List(selection: $model.openAlert) {
            if !urgent.isEmpty { Section("Firing") { rows(urgent) } }
            if !rest.isEmpty { Section(urgent.isEmpty ? "" : "Other rules") { rows(rest) } }
        }
    }

    private func rows(_ rules: [AlertRule]) -> some View {
        ForEach(rules) { rule in
            AlertRow(rule: rule).tag(AlertRef(project: rule.projectId, rule: rule.id))
                .swipeActions {
                    if rule.status() == .firing, model.project(rule.projectId)?.canWrite == true {
                        Button("Acknowledge", systemImage: "checkmark") { Task { await model.change { try await $0.acknowledge(project: rule.projectId, rule: rule.id) } } }.tint(.lensBlue)
                    }
                }
        }
    }
}

struct AlertRow: View {
    let rule: AlertRule
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            TitleRow(title: rule.name) { rule.status().tag }
            Text("\(rule.text(of: rule.lastValue)) now · \(rule.condition)").font(.subheadline).foregroundStyle(.secondary)
            if let project = rule.project { Text(project).font(.caption).foregroundStyle(.secondary) }
        }
        .contentShape(.rect).accessibilityElement(children: .combine)
    }
}
