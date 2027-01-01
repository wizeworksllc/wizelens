import LensKit
import SwiftUI

/// A screen's data: loads, reloads every half minute while it is looked at, and keeps the last good answer when a reload fails.
struct Live<Value: Sendable, Content: View>: View {
    private struct Turn: Hashable { var key: AnyHashable; var active: Bool; var stamp: Int }

    let key: AnyHashable
    let load: (LensClient) async throws -> Value
    @ViewBuilder let content: (Value) -> Content
    @Environment(AppModel.self) private var model
    @Environment(\.scenePhase) private var scene
    @State private var value: Value?
    @State private var problem: String?

    init(_ key: some Hashable, load: @escaping (LensClient) async throws -> Value, @ViewBuilder content: @escaping (Value) -> Content) {
        self.key = AnyHashable(key)
        self.load = load
        self.content = content
    }

    var body: some View {
        Group {
            if let value {
                content(value).safeAreaInset(edge: .bottom) { if let problem { StaleNote(text: problem) } }
            } else if let problem {
                ContentUnavailableView {
                    Label("Could not load this", systemImage: "wifi.exclamationmark")
                } description: { Text(problem) } actions: {
                    Button("Try again") { Task { await refresh() } }.buttonStyle(.borderedProminent)
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .refreshable { await refresh() }
        .onChange(of: key) { (value, problem) = (nil, nil) }
        .task(id: Turn(key: key, active: scene == .active, stamp: model.stamp)) {
            while scene == .active, !Task.isCancelled {
                await refresh()
                try? await Task.sleep(for: .seconds(30))
            }
        }
    }

    private func refresh() async {
        guard let client = model.client else { return }
        do {
            let new = try await load(client)
            if !Task.isCancelled { (value, problem) = (new, nil) }
        } catch {
            if Task.isCancelled || error is CancellationError { return }
            if error as? LensError == .signedOut { model.report(error) } else { problem = error.localizedDescription }
        }
    }
}

private struct StaleNote: View {
    let text: String
    var body: some View {
        Label(text, systemImage: "wifi.exclamationmark")
            .font(.footnote).padding(.horizontal, 14).padding(.vertical, 8)
            .background(.regularMaterial, in: .capsule).padding(.bottom, 8)
    }
}
