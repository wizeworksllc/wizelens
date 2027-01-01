import LensKit
import SwiftUI

struct ErrorsView: View {
    private struct Key: Hashable { var scope: Scope?; var range: TimeRange; var status: String; var search: String; var pages: Int }
    @Environment(AppModel.self) private var model
    @State private var status = "unresolved"
    @State private var text = ""
    @State private var search = ""
    @State private var pages = 1
    @State private var selected: String?

    var body: some View {
        NavigationSplitView {
            VStack(spacing: 0) {
                Picker("Status", selection: $status) { Text("Open").tag("unresolved"); Text("Resolved").tag("resolved"); Text("Ignored").tag("ignored") }
                    .pickerStyle(.segmented).padding(.horizontal).padding(.vertical, 8)
                Live(Key(scope: model.scope, range: model.range, status: status, search: search, pages: pages), load: load) { list in
                    if list.groups.isEmpty { empty } else { rows(list) }
                }
            }
            .navigationTitle("Errors").chrome()
            .searchable(text: $text, prompt: "Message, type, or endpoint")
            .task(id: text) {
                // Wait for a pause in the typing.
                try? await Task.sleep(for: .milliseconds(350))
                if !Task.isCancelled { search = text }
            }
            .onChange(of: [status, search, model.range.rawValue]) { pages = 1 }
            .onChange(of: model.scope) { (pages, selected) = (1, nil) }
        } detail: {
            if let selected { NavigationStack { ErrorDetailView(group: selected).places() }.id(selected) }
            else { Empty(title: "Pick an error", icon: "exclamationmark.triangle", text: "Its stack and where it happens show here.") }
        }
        .navigationSplitViewStyle(.balanced)
    }

    /// Every page up to the one asked for, as one list.
    private func load(_ c: LensClient) async throws -> ErrorList {
        guard let scope = model.scope else { throw CancellationError() }
        var all = try await c.errors(scope, model.range, status: status, search: search)
        for page in stride(from: 2, through: pages, by: 1) {
            let next = try await c.errors(scope, model.range, status: status, search: search, page: page)
            let have = Set(all.groups.map(\.key))
            all.groups += next.groups.filter { !have.contains($0.key) }
            all.issues.merge(next.issues) { $1 }
        }
        return all
    }

    private var empty: some View {
        search.isEmpty
            ? Empty(title: status == "unresolved" ? "No open errors" : "None here", icon: "checkmark.circle", text: "Nothing in the \(model.range.label.lowercased()).")
            : Empty(title: "No match", icon: "magnifyingglass", text: "No error matches “\(search)” in the \(model.range.label.lowercased()).")
    }

    private func rows(_ list: ErrorList) -> some View {
        List(selection: $selected) {
            ForEach(list.groups) { g in
                let issue = list.issues[g.key]
                ErrorRow(group: g, tag: issue?.status == "regressed" ? .regressed : issue?.isNew == true ? .new : nil).tag(g.key)
                    .swipeActions { if model.canWrite { actions(g.key) } }
            }
            if list.groups.count < list.groupCount { Button("Show more") { pages += 1 } }
        }
    }

    @ViewBuilder private func actions(_ key: String) -> some View {
        if status == "unresolved" {
            Button("Resolve", systemImage: "checkmark") { set(key, .resolve) }.tint(.green)
            Button("Ignore", systemImage: "eye.slash") { set(key, .ignore) }.tint(.gray)
        } else { Button("Reopen", systemImage: "arrow.uturn.backward") { set(key, .reopen) }.tint(.lensBlue) }
    }

    private func set(_ key: String, _ action: IssueAction) {
        guard let scope = model.scope else { return }
        Task { await model.change { try await $0.change(key, action, scope) } }
    }
}

struct ErrorRow: View {
    enum Tag { case new, regressed }
    let group: ErrorGroup
    var tag: Tag?

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            TitleRow(title: group.type) {
                switch tag {
                case .new: StatusTag(text: "New", icon: "sparkle", color: .lensBlue)
                case .regressed: StatusTag(text: "Came back", icon: "arrow.uturn.backward", color: .lensWarn)
                case nil: EmptyView()
                }
            }
            Text(group.message).font(.subheadline).lineLimit(2)
            HStack(spacing: 4) {
                Text("\(Format.number(group.count))× · \(group.service) ·")
                Ago(ms: group.lastSeenMs)
            }
            .font(.caption).foregroundStyle(.secondary).lineLimit(1)
        }
        .contentShape(.rect).accessibilityElement(children: .combine)
    }
}
