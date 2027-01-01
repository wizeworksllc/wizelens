import LensKit
import SwiftUI

struct ErrorDetailView: View {
    private struct Key: Hashable { var group: String; var scope: Scope?; var range: TimeRange }
    let group: String
    @Environment(AppModel.self) private var model

    var body: some View {
        Live(Key(group: group, scope: model.scope, range: model.range)) { c in
            guard let scope = model.scope else { throw CancellationError() }
            return try await c.error(group, scope, model.range)
        } content: { d in
            if let g = d.group { ErrorDetailContent(group: g, detail: d) }
            else { Empty(title: "Not in this time range", icon: "clock", text: "This error did not happen in the \(model.range.label.lowercased()).") }
        }
        .navigationTitle("Error").navigationBarTitleDisplayMode(.inline)
    }
}

private struct ErrorDetailContent: View {
    let group: ErrorGroup
    let detail: ErrorDetail
    @Environment(AppModel.self) private var model
    private var isOpen: Bool { detail.issue?.status != "resolved" && detail.issue?.status != "ignored" }

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    Text(group.type).font(.title3.bold())
                    Text(group.message).textSelection(.enabled)
                }
                .padding(.vertical, 4)
                if model.canWrite { controls }
            }
            Section {
                CountChart(buckets: Bucket.list(starts: detail.starts, bad: detail.chart.count), bad: "Errors").frame(height: 160).padding(.vertical, 6)
                Fact("Times", Format.number(group.count))
                if detail.users.count > 0 { Fact("People affected", "\(detail.users.count)") }
                Fact("First seen", Date(ms: detail.issue?.firstSeenMs ?? group.firstSeenMs).formatted(date: .abbreviated, time: .shortened))
                Fact("Service", group.service)
                if let release = group.latest.release { Fact("Release", release) }
            }
            if let stack = group.latest.stack, !stack.isEmpty {
                Section("Newest stack") {
                    ScrollView(.horizontal) { Text(stack).font(.caption.monospaced()).textSelection(.enabled) }
                    ShareLink("Share the stack", item: stack)
                }
            }
            if !detail.endpoints.isEmpty { Section("Where") { ForEach(detail.endpoints, id: \.endpoint) { Fact($0.endpoint, "\(Format.number($0.count))×") } } }
            if !detail.traces.isEmpty {
                Section("Newest traces") {
                    ForEach(detail.traces.prefix(10)) { t in
                        NavigationLink(value: Place.trace(t.traceId)) {
                            HStack { Text(t.path).lineLimit(1); Spacer(); Ago(ms: t.startMs).font(.subheadline).foregroundStyle(.secondary) }
                        }
                    }
                }
            }
        }
    }

    @ViewBuilder private var controls: some View {
        if isOpen {
            Button("Resolve", systemImage: "checkmark") { set(.resolve) }
            Button("Ignore", systemImage: "eye.slash") { set(.ignore) }
        } else {
            LabeledContent("Status", value: detail.issue?.status.capitalized ?? "")
            Button("Reopen", systemImage: "arrow.uturn.backward") { set(.reopen) }
        }
    }

    private func set(_ action: IssueAction) {
        guard let scope = model.scope else { return }
        Task { await model.change { try await $0.change(group.key, action, scope) } }
    }
}
