import LensKit
import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var push = Push.shared
    @State private var tested: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(model.me?.user?.name ?? "").font(.headline)
                        Text(model.me?.user?.email ?? "").font(.subheadline).foregroundStyle(.secondary)
                    }
                    if let server = model.client?.session.server {
                        Fact("Cloud", server.host() ?? "")
                        Link("Manage or delete account", destination: URL(string: "\(server.absoluteString)/_wizelens/#/account")!)
                    }
                }
                notices
                Section { Link("Privacy policy", destination: URL(string: "https://wizelens.com/privacy/")!) }
                Section { Button("Sign out", role: .destructive) { Task { await model.signOut() } } } footer: {
                    Text("Signing out also stops alerts on this device and signs out your watch.")
                }
            }
            .navigationTitle("Settings").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task { await push.refresh() }
            // A tapped notice opens its alert, which this sheet would cover.
            .onChange(of: model.stamp) { dismiss() }
        }
    }

    @ViewBuilder private var notices: some View {
        if let s = push.settings {
            if !s.available {
                Section("Alerts on this device") { Text("This cloud is not set up to send notifications. The person who runs it needs to add an Apple push key.").foregroundStyle(.secondary) }
            } else if push.permission == .denied {
                Section("Alerts on this device") {
                    Text("Notifications are off for WizeLens in iOS Settings.").foregroundStyle(.secondary)
                    Button("Open Settings") { openURL(URL(string: UIApplication.openNotificationSettingsURLString)!) }
                }
            } else {
                Section {
                    Toggle("Notifications", isOn: .init(get: { s.registered }, set: { on in Task { on ? await push.turnOn() : await push.turnOff() } }))
                    if s.registered { Button(tested ?? "Send a test") { Task { await test() } } }
                } header: { Text("Alerts on this device") } footer: { Text("A paired Apple Watch shows them too.") }
                if s.registered { projects(s) }
            }
        }
    }

    private func projects(_ s: PushSettings) -> some View {
        Section {
            ForEach(s.projects) { p in
                Toggle(isOn: .init(get: { p.on }, set: { on in Task { await push.set(project: p.projectId, on: on) } })) {
                    Text(p.project)
                    if model.orgs.count > 1 { Text(p.org) }
                }
            }
        } header: { Text("Projects") } footer: { Text("For all devices you are signed in on.") }
    }

    private func test() async {
        do { tested = try await model.client?.testPush() == true ? "Sent. Look for it now." : "Apple did not take it. Try again." }
        catch { model.report(error) }
    }
}
