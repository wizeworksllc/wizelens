import LensKit
import SwiftUI

/// One request from end to end: each step on the same time line.
struct TraceView: View {
    let id: String
    @Environment(AppModel.self) private var model

    var body: some View {
        Live(id) { c in
            guard let scope = model.scope else { throw CancellationError() }
            return try await c.trace(id, scope)
        } content: { trace in
            List {
                Section {
                    Text(trace.rootName).font(.title3.bold()).textSelection(.enabled)
                    Fact("Took", Format.duration(trace.durationMs))
                    Fact("Started", Date(ms: trace.startMs).formatted(date: .abbreviated, time: .standard))
                    Fact("Service", trace.service)
                }
                Section("Steps") { ForEach(trace.rows.prefix(Self.most), id: \.span.id) { SpanRow(span: $0.span, depth: $0.depth, trace: trace) } }
                if trace.spans.count > Self.most { Text("And \(trace.spans.count - Self.most) more on the web").foregroundStyle(.secondary) }
            }
        }
        .navigationTitle("Trace").navigationBarTitleDisplayMode(.inline)
    }

    private static let most = 300
}

private struct SpanRow: View {
    let span: Trace.Span
    let depth: Int
    let trace: Trace
    private var failed: Bool { span.status == "error" }

    var body: some View {
        VStack(alignment: .leading, spacing: 5) {
            HStack(alignment: .firstTextBaseline) {
                if failed { Image(systemName: "xmark.octagon.fill").font(.caption).foregroundStyle(Color.lensError).accessibilityLabel("Failed") }
                Text(span.name).font(.subheadline.weight(.medium)).lineLimit(2)
                Spacer()
                Text(Format.duration(span.durationMs)).font(.subheadline).monospacedDigit().foregroundStyle(.secondary)
            }
            GeometryReader { g in
                let total = max(trace.durationMs, 1)
                let x = min(max((span.startMs - trace.startMs) / total, 0), 1) * g.size.width
                let w = min(max(span.durationMs / total * g.size.width, 3), max(g.size.width - x, 3))
                RoundedRectangle(cornerRadius: 3).fill(.fill.tertiary)
                RoundedRectangle(cornerRadius: 3).fill(failed ? Health.critical.color : .lensBlue).frame(width: w).offset(x: min(x, g.size.width - 3))
            }
            .frame(height: 6).accessibilityHidden(true)
            Text([span.service, span.statusMessage].compactMap { $0 }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(2)
        }
        .padding(.leading, CGFloat(min(depth, 6)) * 12).accessibilityElement(children: .combine)
    }
}
