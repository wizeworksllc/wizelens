import LensKit
import SwiftUI

/// The bar every tab has: which project, which time range, and settings.
struct Chrome: ViewModifier {
    var ranged = true
    @Environment(AppModel.self) private var model
    @State private var settings = false

    func body(content: Content) -> some View {
        content
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { ScopeMenu() }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    if ranged { RangeMenu() }
                    Button("Settings", systemImage: "person.crop.circle") { settings = true }
                }
            }
            // On iPad the tab bar names the screen, and a list column has no room to say it again.
            .toolbar(removing: UIDevice.current.userInterfaceIdiom == .pad ? .title : nil)
            .sheet(isPresented: $settings) { SettingsView() }
    }
}

extension View {
    func chrome(ranged: Bool = true) -> some View { modifier(Chrome(ranged: ranged)) }
}

private struct ScopeMenu: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Menu {
            ForEach(model.orgs.filter { !$0.projects.isEmpty }) { org in
                Picker(org.name, selection: $model.scope) {
                    if org.projects.count > 1 { Text("All projects").tag(Scope(orgId: org.id) as Scope?) }
                    ForEach(org.projects) { Text($0.name).tag(Scope(orgId: org.id, projectId: $0.id) as Scope?) }
                }
                .pickerStyle(.inline)
            }
        } label: {
            HStack(spacing: 4) {
                Text(model.scopeName).fontWeight(.semibold).lineLimit(1)
                Image(systemName: "chevron.up.chevron.down").font(.caption2)
            }
            .frame(maxWidth: 180)
        }
        .accessibilityLabel("Project: \(model.scopeName)")
    }
}

private struct RangeMenu: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Menu {
            Picker("Time range", selection: $model.range) { ForEach(TimeRange.allCases) { Text($0.label).tag($0) } }
        } label: {
            Text(model.range.rawValue).monospacedDigit()
        }
        .accessibilityLabel("Time range: \(model.range.label)")
    }
}
