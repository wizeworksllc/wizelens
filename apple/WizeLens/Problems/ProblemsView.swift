import LensKit
import SwiftUI

/// Services above their own normal, grouped, with what probably caused it.
struct ProblemsView: View {
    private struct Key: Hashable { var scope: Scope?; var range: TimeRange }
    @Environment(AppModel.self) private var model
    @State private var selected: String?

    var body: some View {
        NavigationSplitView {
            Live(Key(scope: model.scope, range: model.range)) { c in
                guard let scope = model.scope else { throw CancellationError() }
                return try await c.problems(scope, model.range)
            } content: { list in
                if list.problems.isEmpty { empty(list) } else { List(list.problems, selection: $selected) { ProblemRow(problem: $0) } }
            }
            .navigationTitle("Problems").chrome()
            .onChange(of: model.scope) { selected = nil }
        } detail: {
            if let selected { NavigationStack { ProblemDetailView(id: selected) }.id(selected) }
            else { Empty(title: "Pick a problem", icon: "waveform.path.ecg", text: "What went above normal, and the likely cause, show here.") }
        }
        .navigationSplitViewStyle(.balanced)
    }

    private func empty(_ list: ProblemList) -> some View {
        list.baseline.learning
            ? Empty(title: "Still learning", icon: "waveform.path.ecg", text: "WizeLens needs a few days of data to know what is normal for your services.")
            : Empty(title: "Nothing above normal", icon: "checkmark.circle", text: "Every service was at its usual level in the \(model.range.label.lowercased()).")
    }
}

private struct ProblemRow: View {
    let problem: Problem
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                problem.ongoing ? StatusTag(text: "Ongoing", icon: "flame.fill", color: .lensError) : StatusTag(text: "Over", icon: "checkmark.circle", color: .secondary)
                Spacer()
                Ago(ms: problem.startMs).font(.caption).foregroundStyle(.secondary)
            }
            Text(problem.title).font(.body.weight(.medium))
            if let cause = problem.cause { Text(cause.text).font(.subheadline).foregroundStyle(.secondary).lineLimit(2) }
        }
        .accessibilityElement(children: .combine)
    }
}

private struct ProblemDetailView: View {
    private struct Key: Hashable { var id: String; var scope: Scope?; var range: TimeRange }
    let id: String
    @Environment(AppModel.self) private var model

    var body: some View {
        Live(Key(id: id, scope: model.scope, range: model.range)) { c in
            guard let scope = model.scope else { throw CancellationError() }
            return try await c.problem(id, scope, model.range)
        } content: { (p: Problem?) in
            if let p { content(p) } else { Empty(title: "Not in this time range", icon: "clock", text: "Pick a longer range to see this problem again.") }
        }
        .navigationTitle("Problem").navigationBarTitleDisplayMode(.inline)
    }

    private func content(_ p: Problem) -> some View {
        List {
            Section {
                Text(p.title).font(.title3.bold()).padding(.vertical, 4)
                Fact("Started", Date(ms: p.startMs).formatted(date: .abbreviated, time: .shortened))
                Fact(p.ongoing ? "So far" : "Lasted", Format.span((p.ongoing ? Date.now.ms : p.endMs) - p.startMs))
                Fact("Services", p.services.map(\.name).formatted(.list(type: .and)))
            }
            if !p.causes.isEmpty { Section("Likely cause") { ForEach(Array(p.causes.enumerated()), id: \.offset) { Text($1.text).textSelection(.enabled) } } }
            Section("Above normal") {
                ForEach(Array(p.anomalies.enumerated()), id: \.offset) { _, a in
                    VStack(alignment: .leading, spacing: 3) {
                        Text("\(a.metricLabel): \(a.text(of: a.peak.value))").font(.body.weight(.medium))
                        Text("Usually \(a.text(of: a.peak.normal)) · \([a.name, a.endpoint].compactMap { $0 }.joined(separator: " · "))").font(.subheadline).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
                if p.anomalyCount > p.anomalies.count { Text("And \(p.anomalyCount - p.anomalies.count) more on the web").foregroundStyle(.secondary) }
            }
        }
    }
}
