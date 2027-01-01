import LensKit
import SwiftUI

/// Places a list or a card can lead to inside a stack.
enum Place: Hashable {
    case alert(AlertRef), error(String), trace(String)
}

extension View {
    func places() -> some View {
        navigationDestination(for: Place.self) { place in
            switch place {
            case .alert(let ref): AlertDetailView(ref: ref)
            case .error(let key): ErrorDetailView(group: key)
            case .trace(let id): TraceView(id: id)
            }
        }
    }
}

/// A small colored word with an icon, so the state never rides on color alone.
struct StatusTag: View {
    let text: String
    let icon: String
    let color: Color
    /// A selected row on iPad is blue, where the tag's own color cannot be read.
    @Environment(\.backgroundProminence) private var ground

    var body: some View {
        HStack(spacing: 4) { Image(systemName: icon).accessibilityHidden(true); Text(text) }
            .font(.caption.weight(.semibold)).foregroundStyle(ground == .increased ? Color.white : color).lineLimit(1).fixedSize()
    }
}

/// A row's name with its tag beside it, or under it when the text is large.
struct TitleRow<Tag: View>: View {
    let title: String
    @ViewBuilder let tag: Tag
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(alignment: .firstTextBaseline))
        layout {
            Text(title).font(.body.weight(.medium)).frame(maxWidth: .infinity, alignment: .leading)
            tag
        }
    }
}

extension AlertRule.Status {
    var tag: StatusTag {
        switch self {
        case .firing: StatusTag(text: "Firing", icon: "flame.fill", color: .lensError)
        case .acknowledged: StatusTag(text: "Acknowledged", icon: "eye.fill", color: .lensWarn)
        case .muted: StatusTag(text: "Muted", icon: "bell.slash.fill", color: .secondary)
        case .ok: StatusTag(text: "OK", icon: "checkmark.circle.fill", color: .lensOK)
        case .off: StatusTag(text: "Off", icon: "pause.circle", color: .secondary)
        }
    }
}

/// "3 min ago", kept right while the screen stays open.
struct Ago: View {
    let ms: Double
    var body: some View {
        TimelineView(.periodic(from: .now, by: 30)) { Text(Format.ago(ms, now: $0.date)) }
    }
}

/// A label with its value under it or beside it, as the text size allows.
struct Fact: View {
    let label: String
    let value: String
    init(_ label: String, _ value: String) { (self.label, self.value) = (label, value) }
    var body: some View { LabeledContent(label) { Text(value).multilineTextAlignment(.trailing).textSelection(.enabled) } }
}

struct Empty: View {
    let title: String
    let icon: String
    let text: String
    var body: some View { ContentUnavailableView(title, systemImage: icon, description: Text(text)) }
}
