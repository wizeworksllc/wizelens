import LensKit
import SwiftUI

@main
struct WatchApp: App {
    @State private var model = WatchModel.shared
    @Environment(\.scenePhase) private var scene

    var body: some Scene {
        WindowGroup {
            NavigationStack { model.client == nil ? AnyView(PairView()) : AnyView(StatusView()) }
                .environment(model)
                .task(id: scene) {
                    model.start()
                    while scene == .active, !Task.isCancelled {
                        await model.refresh()
                        try? await Task.sleep(for: .seconds(30))
                    }
                }
        }
    }
}

/// No sign-in yet: it comes from the phone.
private struct PairView: View {
    @Environment(WatchModel.self) private var model

    var body: some View {
        ScrollView {
            VStack(spacing: 10) {
                LensMark().frame(width: 52)
                Text("Sign in on your iPhone").font(.headline).multilineTextAlignment(.center)
                Text(model.asking ? "Asking your iPhone…" : model.problem ?? "Open WizeLens there and sign in. This watch follows.").font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
                Button("Check again") { model.askPhone() }.disabled(model.asking)
            }
        }
    }
}
