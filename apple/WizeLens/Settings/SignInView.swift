import AuthenticationServices
import LensKit
import SwiftUI

/// Sign-in happens on the cloud's own page, so passwords, passkeys, two-step codes, and single sign-on all work, and the app sees none of them.
struct SignInView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.webAuthenticationSession) private var web
    @State private var busy = false
    @State private var ownCloud = false
    @AppStorage("server") private var server = ""

    var body: some View {
        VStack(spacing: 28) {
            Spacer()
            LensMark().frame(width: 104)
            VStack(spacing: 8) {
                Text("Wize\(Text("Lens").foregroundStyle(Color.lensBlue))").font(.largeTitle.bold())
                Text("Know when your app breaks, and what broke.").foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            Spacer()
            VStack(spacing: 14) {
                if ownCloud {
                    TextField("Your cloud's address", text: $server, prompt: Text("lens.example.com"))
                        .textContentType(.URL).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .padding(12).background(.fill.tertiary, in: .rect(cornerRadius: 12))
                        .onSubmit(signIn)
                }
                Button(action: signIn) {
                    Group { if busy { ProgressView() } else { Text("Sign in") } }.frame(maxWidth: .infinity).padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent).controlSize(.large).disabled(busy)
                Button(ownCloud ? "Use app.wizelens.com" : "I run my own WizeLens") { withAnimation { ownCloud.toggle() } }.font(.subheadline)
            }
        }
        .padding(28).frame(maxWidth: 440).frame(maxWidth: .infinity)
        .onAppear { ownCloud = !server.isEmpty }
    }

    private func signIn() {
        guard let url = ownCloud ? ServerAddress.parse(server) : ServerAddress.hosted else {
            return model.failure = "Type your cloud's address, such as lens.example.com. It must use https, unless it is on your own network."
        }
        if !ownCloud { server = "" }
        busy = true
        Task {
            defer { busy = false }
            let attempt = SignInAttempt(server: url)
            do {
                try await attempt.checkServer()
                let device = UIDevice.current.userInterfaceIdiom == .pad ? "iPad" : "iPhone"
                let back = try await web.authenticate(using: attempt.page(device: device), callbackURLScheme: SignInAttempt.scheme)
                await model.signedIn(try await attempt.finish(back))
            } catch ASWebAuthenticationSessionError.canceledLogin {
                // The person closed the sheet.
            } catch { model.report(error) }
        }
    }
}
