import LensKit
import SwiftUI

@main
struct WizeLensApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @State private var model = AppModel.shared

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .tint(.lensBlue)
                .task { await model.start() }
        }
    }
}

/// Signed out, or the tabs. On iPad the tabs can become a sidebar.
struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Group {
            switch model.phase {
            case .signedOut: SignInView()
            case .signedIn where model.scope == nil: WaitingView()
            case .signedIn: tabs
            }
        }
        .alert("That did not work", isPresented: $model.failure.isPresent, presenting: model.failure) { _ in
            Button("OK", role: .cancel) {}
        } message: { Text($0) }
    }

    private var tabs: some View {
        @Bindable var model = model
        return TabView(selection: $model.tab) {
            Tab("Home", systemImage: "gauge.with.dots.needle.50percent", value: AppTab.home) { HomeView() }
            Tab("Alerts", systemImage: "bell", value: AppTab.alerts) { AlertsView() }.badge(model.firing)
            Tab("Problems", systemImage: "waveform.path.ecg", value: AppTab.problems) { ProblemsView() }
            Tab("Errors", systemImage: "exclamationmark.triangle", value: AppTab.errors) { ErrorsView() }
            Tab("Uptime", systemImage: "antenna.radiowaves.left.and.right", value: AppTab.uptime) { UptimeView() }
        }
        .tabViewStyle(.sidebarAdaptable)
    }
}

/// Signed in, with nothing to show yet: still loading, offline, or in no organization.
private struct WaitingView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        if let problem = model.startProblem {
            ContentUnavailableView {
                Label("Nothing to show yet", systemImage: "tray")
            } description: {
                Text(problem)
            } actions: {
                Button("Try again") { Task { await model.reloadAccount() } }.buttonStyle(.borderedProminent)
                Button("Sign out", role: .destructive) { Task { await model.signOut() } }
            }
        } else {
            LensMark().frame(width: 72)
        }
    }
}

extension Binding where Value == String? {
    /// For an alert that shows while there is a text.
    var isPresent: Binding<Bool> { .init(get: { wrappedValue != nil }, set: { if !$0 { wrappedValue = nil } }) }
}
