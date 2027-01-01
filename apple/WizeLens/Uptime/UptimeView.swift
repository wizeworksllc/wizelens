import LensKit
import SwiftUI

struct UptimeView: View {
    @Environment(AppModel.self) private var model
    @State private var selected: String?

    var body: some View {
        // One load for both sides: the list already holds all a check's page shows.
        Live(model.scope) { c in
            guard let scope = model.scope else { throw CancellationError() }
            return try await c.uptime(scope)
        } content: { list in
            NavigationSplitView {
                Group {
                    if list.checks.isEmpty { Empty(title: "No uptime checks", icon: "antenna.radiowaves.left.and.right", text: "Add a check on the web, and it shows here.") }
                    else { List(sorted(list.checks), selection: $selected) { CheckRow(check: $0) } }
                }
                .navigationTitle("Uptime").chrome(ranged: false)
            } detail: {
                if let check = list.checks.first(where: { $0.id == selected }) { CheckDetail(check: check, incidents: list.incidents.filter { $0.checkId == check.id }) }
                else { Empty(title: "Pick a check", icon: "antenna.radiowaves.left.and.right", text: "Its uptime and incidents show here.") }
            }
            .navigationSplitViewStyle(.balanced)
        }
    }

    private func sorted(_ checks: [UptimeCheck]) -> [UptimeCheck] {
        checks.sorted { ($0.isDown ? 0 : 1, $0.name.lowercased()) < ($1.isDown ? 0 : 1, $1.name.lowercased()) }
    }
}

extension UptimeCheck {
    var tag: StatusTag {
        if !enabled { return StatusTag(text: "Off", icon: "pause.circle", color: .secondary) }
        switch state {
        case "up": return StatusTag(text: "Up", icon: "checkmark.circle.fill", color: .lensOK)
        case "down": return StatusTag(text: "Down", icon: "xmark.octagon.fill", color: .lensError)
        default: return StatusTag(text: "Waiting", icon: "clock", color: .secondary)
        }
    }

    func share(_ window: String) -> String { (uptime[window] ?? nil).map { Format.percent($0) } ?? "No data" }
}

struct CheckRow: View {
    let check: UptimeCheck
    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            TitleRow(title: check.name) { check.tag }
            Text(check.isDown ? check.lastError ?? check.url : check.url).font(.subheadline).foregroundStyle(.secondary).lineLimit(2)
            if let project = check.project { Text(project).font(.caption).foregroundStyle(.secondary) }
        }
        .contentShape(.rect).accessibilityElement(children: .combine)
    }
}

private struct CheckDetail: View {
    let check: UptimeCheck
    let incidents: [UptimeList.Incident]

    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    check.tag
                    Text(check.name).font(.title2.bold())
                    if check.isDown, let error = check.lastError { Text(error).foregroundStyle(Color.lensError).textSelection(.enabled) }
                }
                .padding(.vertical, 6)
                if let url = URL(string: check.url) { Link(check.url, destination: url).lineLimit(1) }
            }
            Section("Uptime") {
                Fact("Last 24 hours", check.share("24h"))
                Fact("Last 7 days", check.share("7d"))
                Fact("Last 30 days", check.share("30d"))
            }
            Section("Newest run") {
                if let ms = check.lastRunMs { LabeledContent("When") { Ago(ms: ms) } }
                if let ms = check.lastDurationMs { Fact("Took", Format.duration(ms)) }
                if let status = check.lastStatus { Fact("Answer", String(status)) }
                if let tls = check.tlsExpiresMs { Fact("Certificate ends", Date(ms: tls).formatted(date: .abbreviated, time: .omitted)) }
                Fact("Runs every", "\(check.intervalMin) min")
            }
            if !incidents.isEmpty {
                Section("Incidents") {
                    ForEach(incidents) { i in
                        VStack(alignment: .leading, spacing: 3) {
                            Text("\(Date(ms: i.startMs).formatted(date: .abbreviated, time: .shortened)) · \(i.endMs.map { Format.span($0 - i.startMs) } ?? "still down")").font(.body.weight(.medium))
                            Text(i.reason).font(.subheadline).foregroundStyle(.secondary)
                        }
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
        .navigationTitle("Check").navigationBarTitleDisplayMode(.inline)
    }
}
