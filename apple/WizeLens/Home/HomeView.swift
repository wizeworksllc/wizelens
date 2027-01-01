import LensKit
import SwiftUI

/// How things are, in one look: the lens, what needs a person, then the numbers.
struct HomeView: View {
    struct Data: Sendable { var overview: Overview; var alerts: [AlertRule]; var down: [UptimeCheck] }
    private struct Key: Hashable { var scope: Scope?; var range: TimeRange }
    @Environment(AppModel.self) private var model

    var body: some View {
        NavigationStack {
            Live(Key(scope: model.scope, range: model.range), load: load) { HomeContent(data: $0) }
                .background(Color(.systemGroupedBackground))
                .navigationTitle("Home").navigationBarTitleDisplayMode(.inline)
                .chrome().places()
        }
    }

    private func load(_ c: LensClient) async throws -> Data {
        guard let scope = model.scope else { throw CancellationError() }
        async let overview = c.overview(scope, model.range)
        async let alerts = c.alerts(scope)
        async let uptime = c.uptime(scope)
        let d = try await Data(overview: overview, alerts: alerts.rules.byUrgency(), down: uptime.checks.filter(\.isDown))
        model.count(d.alerts)
        return d
    }
}

private struct HomeContent: View {
    let data: HomeView.Data
    @Environment(\.horizontalSizeClass) private var width
    private var firing: [AlertRule] { data.alerts.filter { $0.status() <= .acknowledged } }

    private var health: Health {
        if data.alerts.contains(where: { $0.status() == .firing }) || !data.down.isEmpty { return .critical }
        if !firing.isEmpty { return .warning }
        return data.overview.empty ? .unknown : .healthy
    }

    private var headline: String {
        let new = data.alerts.filter { $0.status() == .firing }.count
        let parts = [new > 0 ? "\(new) alert\(new == 1 ? "" : "s") firing" : nil, data.down.isEmpty ? nil : "\(data.down.count) check\(data.down.count == 1 ? "" : "s") down"].compactMap { $0 }
        if !parts.isEmpty { return parts.joined(separator: ", ") }
        return switch health {
        case .warning: "Someone is on it"
        case .unknown: "No requests in this range"
        default: "All quiet"
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                VStack(spacing: 12) {
                    LensMark(health: health).frame(width: 96)
                    Text(headline).font(.title2.bold()).multilineTextAlignment(.center)
                }
                .padding(.vertical, 12).accessibilityElement(children: .combine)
                if Push.shared.shouldOffer { PushOffer() }
                if !firing.isEmpty || !data.down.isEmpty { NeedsYou(alerts: firing, down: data.down) }
                if !data.overview.empty {
                    Numbers(overview: data.overview)
                    let wide = width == .regular
                    let layout = wide ? AnyLayout(HStackLayout(alignment: .top, spacing: 20)) : AnyLayout(VStackLayout(spacing: 20))
                    layout {
                        if !data.overview.freshErrors.isEmpty { FreshErrors(rows: data.overview.freshErrors) }
                        ServicesCard(services: data.overview.services)
                    }
                }
            }
            .padding().frame(maxWidth: 1100).frame(maxWidth: .infinity)
        }
    }
}

private struct PushOffer: View {
    var body: some View {
        Card {
            VStack(alignment: .leading, spacing: 10) {
                Label("Get alerts on this device", systemImage: "bell.badge").font(.headline)
                Text("Hear about a firing alert at once, and acknowledge it from the lock screen or your watch.").font(.subheadline).foregroundStyle(.secondary)
                Button("Turn on notifications") { Task { await Push.shared.turnOn() } }.buttonStyle(.borderedProminent)
            }
        }
    }
}
